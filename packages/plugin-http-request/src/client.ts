/**
 * HTTP 客户端核心类
 */

import type {
    HttpClientConfig,
    PartialHttpClientConfig,
    HttpRequestOptions,
    HttpResponse,
    IHttpAdapter,
    IHttpClient,
    ILogger,
    IHttpClientLogger,
    IForwardProxy,
    ISsrfGuard,
    IStreamMetrics
} from './types/index.js';
import {
    mergeConfig,
    validateConfig
} from './config.js';
import { SsrfGuard } from './security/index.js';
import {
    AxiosAdapter,
    UndiciAdapter
} from './adapter/index.js';
import {
    NullLogger,
    NsHttpClientLogger
} from './logger/index.js';
import { EClientAdapter } from './const/index.js';
import { HttpError } from './types/index.js';
import {
    DomainUtils,
    RedirectUtils,
    TraceContextUtils
} from './utils/index.js';
import {
    PassThrough,
    pipeline,
    Readable
} from 'node:stream';
import { finished } from 'node:stream/promises';
import { MetricsTransform } from './stream/index.js';

type ForwardProxyDecision = {
    shouldProxy: false,
    reason: 'disabled' | 'invalid_url' | 'unsupported_protocol' | 'no_proxy' | 'missing_proxy_url',
    hostname?: string,
    protocol?: string,
    pattern?: string
} | {
    shouldProxy: true,
    hostname: string,
    protocol: string,
    isHttps: boolean,
    proxyUrl: string
};

/**
 * HTTP 客户端
 */
export class NsHttpClient implements IHttpClient {
    private config: HttpClientConfig;
    private adapter: IHttpAdapter;
    private ssrfGuard: ISsrfGuard;
    private logger: ILogger;
    private httpLogger?: IHttpClientLogger;
    private forwardProxy?: IForwardProxy;

    constructor(userConfig: PartialHttpClientConfig = {}) {
        // 合并配置
        this.config = mergeConfig(userConfig);

        // 验证配置
        validateConfig(this.config);

        // 初始化日志记录器
        this.logger = this.initLogger();
        this.httpLogger = this.initHttpLogger();

        // 初始化 SSRF 防护
        this.ssrfGuard = new SsrfGuard(this.config.security);

        // 初始化适配器
        this.adapter = this.initAdapter();

        this.logger.debug('NsHttpClient initialized', {
            adapter: this.config.adapter,
            security: {
                enableDnsValidation: this.config.security.enableDnsValidation,
                enableIpValidation: this.config.security.enableIpValidation,
                allowPrivateIp: this.config.security.allowPrivateIp
            }
        });
    }

    /**
     * 从配置创建 HTTP 客户端
     * @param config
     */
    public static fromHttpClientConfig(config: PartialHttpClientConfig = {}): NsHttpClient {
        return new NsHttpClient(config);
    }

    /**
     * 挂载适配器.
     * @param adapter
     */
    public withAdapter(adapter: EClientAdapter): this {
        this.config.adapter = adapter;
        this.adapter = this.initAdapter();
        return this;
    }

    /**
     * 挂载正向代理.
     * @param proxy
     */
    public withForwardProxy(proxy: IForwardProxy): this {
        this.forwardProxy = proxy;
        this.logger.info('Forward proxy configured', {
            enabled: proxy.enabled,
            http_proxy: proxy.http_proxy,
            https_proxy: proxy.https_proxy,
            no_proxy_count: proxy.no_proxy?.length || 0
        });
        return this;
    }

    /**
     * 初始化日志记录器
     */
    private initLogger(): ILogger {
        if (!this.config.logging.enabled) {
            return new NullLogger();
        }

        return this.config.logging.logger || new NullLogger();
    }

    /**
     * 初始化 HTTP 客户端日志记录器
     */
    private initHttpLogger(): IHttpClientLogger | undefined {
        if (!this.config.logging.enabled) {
            return undefined;
        }

        // 如果用户提供了自定义的 httpLogger，直接使用
        if (this.config.logging.httpLogger) {
            return this.config.logging.httpLogger;
        }

        // 否则，使用 NsHttpClientLogger 包装通用的 logger
        return NsHttpClientLogger.create(
            this.logger,
            this.config.logging.filter,
            {
                logRequestBody: this.config.logging.logRequestBody,
                logResponseBody: this.config.logging.logResponseBody,
                bodyMaxLength: this.config.logging.bodyMaxLength
            }
        );
    }

    /**
     * 初始化适配器
     */
    private initAdapter(): IHttpAdapter {
        const adapter = this.config.adapter === EClientAdapter.axios
            ? new AxiosAdapter(this.config.request, this.config.security, this.logger)
            : new UndiciAdapter(this.config.request, this.config.security, this.logger);

        if (!adapter.isAvailable()) {
            throw new Error(
                `Adapter "${ this.config.adapter }" is not available. ` +
                `Please install it: npm install ${ this.config.adapter }`
            );
        }

        return adapter;
    }

    /**
     * 发送 HTTP 请求
     * @param options 请求选项
     * @returns 响应结果
     */
    public async request<T = any>(options: HttpRequestOptions): Promise<HttpResponse<T>> {
        const startTime = Date.now();

        try {
            return await this.safeRequest<T>(options, this.config.request.maxRedirects);
        } catch (error) {
            // 记录错误日志
            this.logError(options, error, Date.now() - startTime);
            throw error;
        }
    }

    /**
     * 
     * @param options 请求选项
     * @param remainedRedirects 剩余可重定向次数
     * @returns 响应结果
     */
    private async safeRequest<T>(options: HttpRequestOptions, remainedRedirects: number): Promise<HttpResponse<T>> {
        const startTime = Date.now();
        const forwardProxyDecision = this.resolveForwardProxyDecision(options.url);

        // 安全验证
        const { safeUrl, result: ssrfResult } = await this.ssrfGuard.validateAndGetSafeUrl(
            options.url,
            {
                skipDnsValidation: forwardProxyDecision.shouldProxy,
                skipDnsValidationReason: forwardProxyDecision.shouldProxy ? 'forward_proxy' : undefined
            }
        );

        this.logger.debug('URL validation passed', {
            originalUrl: options.url,
            safeUrl,
            resolvedIps: ssrfResult.resolvedIps,
            dnsValidationSkipped: ssrfResult.dnsValidationSkipped,
            dnsValidationSkipReason: ssrfResult.dnsValidationSkipReason,
            scenario: options.scenario
        });

        if (ssrfResult.dnsValidationSkipped && forwardProxyDecision.shouldProxy) {
            this.logger.debug('Skipped target DNS validation because request uses forward proxy', {
                hostname: forwardProxyDecision.hostname,
                proxyUrl: forwardProxyDecision.proxyUrl
            });
        }

        // 使用安全的 URL 发起请求
        const safeOptions: HttpRequestOptions = {
            ...options,
            url: safeUrl
        };

        // 处理 W3C Trace Context traceparent 头
        if (options.traceparent) {
            // 验证 traceparent 格式
            if (!TraceContextUtils.isValidTraceParent(options.traceparent)) {
                this.logger.warn('Invalid traceparent format, ignoring', {
                    traceparent: options.traceparent
                });
            } else {
                safeOptions.headers = {
                    ...safeOptions.headers,
                    traceparent: options.traceparent
                };

                this.logger.debug('Traceparent header added', {
                    traceparent: options.traceparent,
                    sampled: TraceContextUtils.isSampled(options.traceparent)
                });
            }
        }

        // 应用正向代理配置
        if (this.forwardProxy) {
            this.applyForwardProxy(safeOptions, forwardProxyDecision);
        }

        // 发起请求
        const response = await this.adapter.request<T>(safeOptions);

        // 需要重定向时，继续跟跳
        if (RedirectUtils.isRedirectStatus(response.status)) {
            try {
                if (remainedRedirects === undefined || remainedRedirects <= 0) {
                    throw new Error('max redirects');
                }
                const redirectOptions = RedirectUtils.buildRedirectOptions(
                    safeOptions,
                    response,
                    this.adapter.name,
                    this.config.request.timeout
                );
                if (redirectOptions) {
                    RedirectUtils.consumeRedirectTimeout(redirectOptions, startTime);
                    // 下一跳前，把中间响应的流先丢掉，以免占用连接
                    await this.discardResponseStream(response);
                    const nextRemainedRedirects = remainedRedirects - 1;
                    return await this.safeRequest<T>(redirectOptions, nextRemainedRedirects);
                }
            } catch (error) {
                await this.discardResponseStream(response);
                throw error;
            }
        }

        // 首次响应时间（TTFB）
        const ttfb = Date.now() - startTime;

        // 如果是流式响应，包装流对象以追踪完整生命周期
        if (options.responseType === 'stream' && this.isStreamResponse(response.data)) {
            return this.wrapStreamResponse(safeOptions, response, startTime, ttfb);
        }

        // 记录非流式响应日志
        this.logResponse(safeOptions, response, ttfb);

        return response;
    }

    /**
     * 发送 GET 请求
     * @param url - 请求地址
     * @param options - 可选的单次请求配置
     */
    public async get<T = any>(
        url: string,
        options?: Partial<Omit<HttpRequestOptions, 'method' | 'url'>>
    ): Promise<HttpResponse<T>> {
        return await this.request<T>({
            ...options,
            method: 'GET',
            url
        });
    }

    /**
     * 发送 POST 请求
     * @param url - 请求地址
     * @param body - 可选的请求体
     * @param options - 可选的单次请求配置
     */
    public async post<T = any>(
        url: string,
        body?: any,
        options?: Partial<Omit<HttpRequestOptions, 'method' | 'url' | 'body'>>
    ): Promise<HttpResponse<T>> {
        return await this.request<T>({
            ...options,
            method: 'POST',
            url,
            body
        });
    }

    /**
     * 发送 PUT 请求
     * @param url - 请求地址
     * @param body - 可选的请求体
     * @param options - 可选的单次请求配置
     */
    public async put<T = any>(
        url: string,
        body?: any,
        options?: Partial<Omit<HttpRequestOptions, 'method' | 'url' | 'body'>>
    ): Promise<HttpResponse<T>> {
        return await this.request<T>({
            ...options,
            method: 'PUT',
            url,
            body
        });
    }

    /**
     * 发送 DELETE 请求
     * @param url - 请求地址
     * @param options - 可选的单次请求配置
     */
    public async delete<T = any>(
        url: string,
        options?: Partial<Omit<HttpRequestOptions, 'method' | 'url'>>
    ): Promise<HttpResponse<T>> {
        return await this.request<T>({
            ...options,
            method: 'DELETE',
            url
        });
    }

    /**
     * 发送 PATCH 请求
     * @param url - 请求地址
     * @param body - 可选的请求体
     * @param options - 可选的单次请求配置
     */
    public async patch<T = any>(
        url: string,
        body?: any,
        options?: Partial<Omit<HttpRequestOptions, 'method' | 'url' | 'body'>>
    ): Promise<HttpResponse<T>> {
        return await this.request<T>({
            ...options,
            method: 'PATCH',
            url,
            body
        });
    }

    /**
     * 记录响应日志
     */
    private logResponse(
        options: HttpRequestOptions,
        response: HttpResponse,
        duration: number,
        streamMetrics?: IStreamMetrics
    ): void {
        if (!this.httpLogger) {
            return;
        }

        // 计算实际重试次数
        const retryCount = options.retries ?? this.config.request.retries;

        this.httpLogger.logSuccess({
            request: {
                method: options.method,
                url: options.url,
                headers: options.headers,
                body: options.body,
                scenario: options.scenario,
                meta: options.meta
            },
            response,
            duration,
            retryCount,
            streamMetrics
        });
    }

    /**
     * 销毁不再交给调用方的响应流
     */
    private async discardResponseStream(response: HttpResponse): Promise<void> {
        const data = response.data;
        if (!(data instanceof Readable) || data.destroyed) {
            return;
        }
        const done = finished(data);
        data.destroy();
        await done.catch(() => undefined);
    }

    /**
     * 判断响应数据是否为流对象（Node.js Readable）
     */
    private isStreamResponse(data: any): boolean {
        // undici 和 axios 都返回 Node.js Readable
        return data instanceof Readable;
    }

    /**
     * 包装流式响应，追踪流的完整生命周期
     */

    /* eslint-disable max-lines-per-function */
    private wrapStreamResponse<T>(
        options: HttpRequestOptions,
        response: HttpResponse<T>,
        requestStartTime: number,
        ttfb: number
    ): HttpResponse<T> {
        const stream = response.data as any;

        // 记录首次响应日志（流开始）
        this.logResponse(options, response, ttfb, {
            ttfb,
            completed: false
        });

        this.logger.debug('Stream response started', {
            method: options.method,
            url: options.url,
            ttfb,
            status: response.status
        });

        // 所有适配器都返回 Node.js Readable
        const originalStream = stream as Readable;
        const metrics = new MetricsTransform();
        const wrappedStream = new PassThrough();

        // 监听 wrappedStream 的结束事件记录日志
        wrappedStream.on('end', () => {
            const totalDuration = Date.now() - requestStartTime;
            const bytesTransferred = metrics.getBytesTransferred();
            this.logStreamCompleted(
                options,
                response,
                ttfb,
                totalDuration,
                bytesTransferred
            );
        });

        // 监听 wrappedStream 的错误事件记录日志
        wrappedStream.on('error', (error: Error) => {
            const totalDuration = Date.now() - requestStartTime;
            const bytesTransferred = metrics.getBytesTransferred();
            this.logger.error('Stream read error', {
                method: options.method,
                url: options.url,
                ttfb,
                totalDuration,
                bytesTransferred,
                error: error.message
            });
        });

        // 使用 pipeline 连接流，自动处理错误传播和资源清理, 要求最后一个参数必须是回调函数
        pipeline(originalStream, metrics, wrappedStream, () => {});

        // 返回包装后的响应
        return {
            ...response,
            data: wrappedStream as T
        };
    }

    /**
     * 记录流完成日志
     */
    private logStreamCompleted(
        options: HttpRequestOptions,
        response: HttpResponse,
        ttfb: number,
        totalDuration: number,
        bytesTransferred: number
    ): void {
        // 记录流完成日志
        this.logResponse(options, response, totalDuration, {
            ttfb,
            completed: true,
            totalDuration,
            bytesTransferred
        });

        this.logger.debug('Stream response completed', {
            method: options.method,
            url: options.url,
            ttfb,
            totalDuration,
            streamDuration: totalDuration - ttfb,
            bytesTransferred,
            throughput: bytesTransferred > 0 && totalDuration > ttfb
                ? `${ (bytesTransferred / 1024 / ((totalDuration - ttfb) / 1000)).toFixed(2) } KB/s`
                : 'N/A'
        });
    }

    /**
     * 记录错误日志
     */
    private logError(options: HttpRequestOptions, error: any, duration: number): void {
        if (!this.httpLogger) {
            return;
        }

        // 计算实际重试次数
        const retryCount = options.retries ?? this.config.request.retries;

        const httpError = error instanceof HttpError ? error : undefined;

        this.httpLogger.logFailed({
            request: {
                method: options.method,
                url: options.url,
                headers: options.headers,
                body: options.body,
                scenario: options.scenario,
                meta: options.meta
            },
            error: error instanceof Error ? error : new Error(String(error)),
            errorCode: httpError?.code || 'UNKNOWN_ERROR',
            status: httpError?.status,
            response: httpError?.response,
            duration,
            retryCount
        });
    }

    /**
     * 应用正向代理配置
     * @param options 请求选项
     * @param decision 已解析的正向代理路由决策
     */
    private applyForwardProxy(
        options: HttpRequestOptions,
        decision = this.resolveForwardProxyDecision(options.url)
    ): void {
        this.applyForwardProxyDecision(options, decision);
    }

    /**
     * 解析正向代理路由决策
     * @param url 请求 URL
     */
    private resolveForwardProxyDecision(url: string): ForwardProxyDecision {
        if (!this.forwardProxy || !this.forwardProxy.enabled) {
            return {
                shouldProxy: false,
                reason: 'disabled'
            };
        }

        const { https_proxy, http_proxy, no_proxy } = this.forwardProxy;

        // 解析目标 URL
        let targetUrl: URL;
        try {
            targetUrl = new URL(url);
        } catch {
            return {
                shouldProxy: false,
                reason: 'invalid_url'
            };
        }

        const hostname = targetUrl.hostname;

        // 检查 no_proxy 规则（使用传统匹配模式）
        const noProxyRegExps = DomainUtils.createLegacyDomainMatchers(no_proxy ?? []);
        if (noProxyRegExps.length > 0 && hostname) {
            for (const noProxyRegex of noProxyRegExps) {
                if (noProxyRegex.test(hostname)) {
                    return {
                        shouldProxy: false,
                        reason: 'no_proxy',
                        hostname,
                        pattern: noProxyRegex.source
                    };
                }
            }
        }

        const protocol = targetUrl.protocol || 'http:';
        if (protocol !== 'http:' && protocol !== 'https:') {
            return {
                shouldProxy: false,
                reason: 'unsupported_protocol',
                hostname,
                protocol
            };
        }

        const isHttps = protocol === 'https:';
        const proxyUrl = isHttps ? https_proxy : http_proxy;

        if (!proxyUrl) {
            return {
                shouldProxy: false,
                reason: 'missing_proxy_url',
                hostname,
                protocol
            };
        }

        return {
            shouldProxy: true,
            hostname,
            protocol,
            isHttps,
            proxyUrl
        };
    }

    /**
     * 根据已解析的路由决策应用正向代理配置
     * @param options 请求选项
     * @param decision 正向代理路由决策
     */
    private applyForwardProxyDecision(options: HttpRequestOptions, decision: ForwardProxyDecision): void {
        if (!decision.shouldProxy) {
            if (decision.reason === 'no_proxy') {
                this.logger.debug('Skip proxy for no_proxy matched host', {
                    hostname: decision.hostname,
                    pattern: decision.pattern
                });
                return;
            }

            if (decision.reason === 'missing_proxy_url') {
                this.logger.warn('Forward proxy enabled but proxy URL not configured', {
                    protocol: decision.protocol
                });
            }
            return;
        }

        const { proxyUrl, isHttps, protocol } = decision;

        // 将代理信息附加到请求元数据中，由适配器处理
        options.meta = {
            ...options.meta,
            __forwardProxy: {
                proxyUrl,
                isHttps,
                protocol
            }
        };

        this.logger.debug('Applied forward proxy', {
            url: options.url,
            proxyUrl,
            isHttps
        });
    }


    /**
     * 清空 DNS 缓存
     */
    public clearDnsCache(): void {
        this.ssrfGuard.clearDnsCache();
        this.logger.debug('DNS cache cleared');
    }

    /**
     * 获取 DNS 缓存大小
     * @returns 缓存条目数量
     */
    public getDnsCacheSize(): number {
        return this.ssrfGuard.getDnsCacheSize();
    }
}
