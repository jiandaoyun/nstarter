/**
 * Undici 适配器实现
 */

import type {
    HttpRequestOptions,
    HttpResponse
} from '../types/index.js';
import {
    HttpError,
    RequestTimeoutError,
    ResponseTooLargeError
} from '../types/index.js';
import { BaseHttpAdapter } from './base.js';
import undici, {
    Agent,
    ProxyAgent,
    type Dispatcher
} from 'undici';
import { STATUS_CODES } from 'http';
import { EClientAdapter } from '../const/index.js';
import { RedirectUtils } from '../utils/index.js';

interface RequestTimeoutState {
    signal?: AbortSignal;
    timeout?: number;
    readonly timedOut: boolean;
    cleanup: () => void;
}

/**
 * Undici 适配器
 */
export class UndiciAdapter extends BaseHttpAdapter {
    public readonly name = EClientAdapter.undici as const;

    /**
     * 检查 Undici 是否可用
     */
    public isAvailable(): boolean {
        return !!undici;
    }

    /**
     * 发送请求
     * @param options 请求选项
     */
    protected async sendRequest<T>(options: HttpRequestOptions): Promise<HttpResponse<T>> {
        if (!this.isAvailable()) {
            throw new Error('Undici is not available. Please install it: npm install undici');
        }

        const fullUrl = this.buildUrl(options.url, options.params);
        const headers = this.prepareHeaders(options.headers);
        const body = this.prepareBody(options.body, headers);
        const timeoutState = this.createRequestTimeoutState(options);
        const dispatcher = this.buildDispatcher(options);
        const undiciOptions = this.buildUndiciOptions(options, headers, body, dispatcher, timeoutState);

        try {
            const startTime = Date.now();
            const response = await undici.request(fullUrl, undiciOptions);
            const duration = Date.now() - startTime;

            this.logger?.debug('HTTP request completed', {
                method: options.method,
                url: fullUrl,
                status: response.statusCode,
                duration
            });

            if (options.responseType === 'stream') {
                timeoutState.cleanup();
            }

            // 读取过程中会按 maxResponseBodySize 提前拒绝/中断，超限时不会把完整响应体读入内存
            const data = await this.readResponseBody<T>(response, options);

            const httpResponse: HttpResponse<T> = {
                status: response.statusCode,
                statusText: this.getStatusText(response.statusCode),
                headers: this.normalizeHeaders(response.headers),
                data,
                config: options
            };

            this.ensureSuccessStatus(httpResponse);

            return httpResponse;
        } catch (error: unknown) {
            if (timeoutState.timedOut) {
                throw new RequestTimeoutError(timeoutState.timeout, options, error);
            }
            throw this.handleUndiciError(error, options);
        } finally {
            timeoutState.cleanup();
            // buildDispatcher 为每个请求单独创建 Agent/ProxyAgent，用完需要关闭，否则连接池与 keep-alive 连接会一直保留。
            dispatcher?.close().catch(() => undefined);
        }
    }

    /**
     * 准备请求头
     * @param headers 原始请求头
     */
    private prepareHeaders(headers?: Record<string, string | number | string[]>): Record<string, string | string[]> {
        const prepared: Record<string, string | string[]> = {};
        if (headers) {
            for (const [key, value] of Object.entries(headers)) {
                prepared[key] = typeof value === 'number' ? String(value) : value;
            }
        }
        return prepared;
    }

    /**
     * 准备请求体
     * @param body 原始请求体
     * @param headers 请求头
     */
    private prepareBody(body: any, headers: Record<string, string | string[]>): Dispatcher.DispatchOptions['body'] {
        if (body === undefined) {
            return undefined;
        }

        if (this.shouldSerializeJson(body)) {
            // 自动设置 Content-Type
            if (!headers['content-type'] && !headers['Content-Type']) {
                headers['Content-Type'] = 'application/json';
            }
            return JSON.stringify(body);
        }

        return body;
    }

    /**
     * 判断是否应自动序列化为 JSON。
     */
    private shouldSerializeJson(body: any): boolean {
        if (Array.isArray(body)) {
            return true;
        }

        if (body === null || typeof body !== 'object') {
            return false;
        }

        const prototype = Object.getPrototypeOf(body);
        return prototype === Object.prototype || prototype === null;
    }

    /**
     * 构建 Dispatcher（代理或 TLS 配置）
     * @param options 请求选项
     */
    private buildDispatcher(options: HttpRequestOptions): Dispatcher | undefined {
        let dispatcher: Dispatcher | undefined;
        const timeout = this.resolveUndiciTimeout(options);

        // 如果 rejectUnauthorized 为 false，需要创建 Agent 来设置 TLS 选项
        if (!this.securityConfig.rejectUnauthorized) {
            dispatcher = new Agent({
                connectTimeout: timeout,
                connect: {
                    rejectUnauthorized: false
                }
            });
        }

        // 有代理时，创建 ProxyAgent
        if (this.requestConfig.proxy) {
            dispatcher = this.createGlobalProxyAgent(timeout);
        }

        // 设置正向代理（如果请求元数据中包含代理信息，会覆盖全局代理配置）
        const forwardProxyMeta = options.meta?.__forwardProxy;
        if (forwardProxyMeta) {
            dispatcher = this.createForwardProxyAgent(forwardProxyMeta.proxyUrl, timeout);
        }

        return dispatcher;
    }

    /**
     * 创建全局代理 Agent
     * @param timeout 请求总超时时间
     */
    private createGlobalProxyAgent(timeout?: number): ProxyAgent {
        const { protocol, host, port, auth } = this.requestConfig.proxy!;
        let proxyUrl = `${ protocol }://${ host }:${ port }`;

        if (auth) {
            const encodedUsername = encodeURIComponent(auth.username);
            const encodedPassword = encodeURIComponent(auth.password);
            proxyUrl = `${ protocol }://${ encodedUsername }:${ encodedPassword }@${ host }:${ port }`;
        }

        const agent = new ProxyAgent({
            uri: proxyUrl,
            connectTimeout: timeout,
            requestTls: {
                rejectUnauthorized: this.securityConfig.rejectUnauthorized
            }
        });

        this.logger?.debug('Using ProxyAgent with global proxy config', {
            host,
            port,
            protocol,
            rejectUnauthorized: this.securityConfig.rejectUnauthorized
        });

        return agent;
    }

    /**
     * 创建正向代理 Agent
     * @param proxyUrl 代理 URL
     * @param timeout 请求总超时时间
     */
    private createForwardProxyAgent(proxyUrl: string, timeout?: number): ProxyAgent {
        const agent = new ProxyAgent({
            uri: proxyUrl,
            connectTimeout: timeout,
            requestTls: {
                rejectUnauthorized: this.securityConfig.rejectUnauthorized
            }
        });

        this.logger?.debug('Using ProxyAgent for forward proxy (overrides global proxy)', {
            proxyUrl,
            rejectUnauthorized: this.securityConfig.rejectUnauthorized
        });

        return agent;
    }

    /**
     * 构建单次请求选项，由客户端逐跳处理重定向
     * @param options - 本次请求的配置
     * @param headers - 已标准化的请求头
     * @param body - 已转换的请求体，未指定时不发送请求体
     * @param dispatcher - 请求专用的调度器，未指定时使用全局调度器
     * @param timeoutState - 整次请求的超时状态，未指定时不传入中断信号
     */
    private buildUndiciOptions(
        options: HttpRequestOptions,
        headers: Record<string, string | string[]>,
        body: Dispatcher.DispatchOptions['body'],
        dispatcher?: Dispatcher,
        timeoutState?: RequestTimeoutState
    ): Parameters<typeof undici.request<null>>[1] {
        const timeout = this.resolveUndiciTimeout(options);
        return {
            method: options.method as Dispatcher.HttpMethod,
            headers,
            body,
            bodyTimeout: timeout,
            headersTimeout: timeout,
            ...(timeoutState?.signal && { signal: timeoutState.signal }),
            ...(dispatcher && { dispatcher }),
        };
    }

    /**
     * 创建请求总耗时控制器。
     * undici 的 headersTimeout/bodyTimeout 只覆盖阶段等待；这里补齐 axios timeout 的整次请求预算语义。
     */
    private createRequestTimeoutState(options: HttpRequestOptions): RequestTimeoutState {
        const timeout = this.resolveTimeout(options);
        if (!this.isPositiveTimeout(timeout)) {
            return {
                timeout,
                timedOut: false,
                cleanup: () => {}
            };
        }

        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, timeout);
        timer.unref?.();

        return {
            signal: controller.signal,
            timeout,
            get timedOut() {
                return timedOut;
            },
            cleanup: () => clearTimeout(timer)
        };
    }

    /**
     * 获取请求级超时时间。
     */
    private resolveTimeout(options: HttpRequestOptions): number | undefined {
        return options.timeout ?? this.requestConfig.timeout;
    }

    /**
     * 获取传给 undici 的阶段超时时间。0 用于内部禁用 undici 默认阶段超时。
     */
    private resolveUndiciTimeout(options: HttpRequestOptions): number {
        const timeout = this.resolveTimeout(options);
        return this.isPositiveTimeout(timeout) ? timeout : 0;
    }

    /**
     * 判断超时时间是否启用。
     */
    private isPositiveTimeout(timeout?: number): timeout is number {
        return typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0;
    }

    /**
     * 处理 Undici 错误
     * @param error 错误对象
     * @param options 请求选项
     */
    private handleUndiciError(error: unknown, options: HttpRequestOptions): HttpError {
        if (error instanceof HttpError) {
            return error;
        }

        const errorMessage = error instanceof Error ? error.message : 'Undici request failed';
        const errorCode = (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string')
            ? error.code
            : 'UNDICI_ERROR';

        return new HttpError(
            errorMessage,
            errorCode,
            undefined,
            undefined,
            options
        );
    }

    /**
     * 2xx 和 304 作为成功结果返回。undici 未跟跳的 3xx 交回调用方。
     */
    private ensureSuccessStatus(response: HttpResponse): void {
        if (
            (response.status >= 200 && response.status < 300)
            || response.status === 304
            || RedirectUtils.isRedirectStatus(response.status)
        ) {
            return;
        }

        throw new HttpError(
            `Request failed with status code ${ response.status }`,
            response.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
            response.status,
            response,
            response.config
        );
    }

    /**
     * 解析 Content-Length 响应头。仅接受合法的非负整数，重复头/非法值视为未知。
     */
    private parseContentLength(value: string | string[] | undefined): number | undefined {
        if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) {
            return undefined;
        }
        const length = Number(value.trim());
        return Number.isSafeInteger(length) ? length : undefined;
    }

    /**
     * 丢弃未读完的响应体并终止下载。
     * undici 的 BodyReadable.destroy() 不带错误时会以 RequestAbortedError 触发 error 事件，
     * 没有监听器会变成未捕获异常，因此先挂空监听器。
     */
    private discardBody(response: Dispatcher.ResponseData): void {
        response.body.on('error', () => undefined);
        response.body.destroy();
    }

    /**
     * 带大小上限地读取非流式响应体。
     *
     * 1. Content-Length 预检：响应头已声明超限时，不读取响应体，直接销毁并拒绝。
     * 2. 逐分块累计字节数，累计值超过上限（等于上限放行）立即销毁响应流并拒绝，后续数据不再下载；
     *    该行为对齐 axios（Node http 适配器）的 maxContentLength。
     */
    private async readBodyWithLimit(response: Dispatcher.ResponseData, options: HttpRequestOptions): Promise<Buffer> {
        const maxRespBodySize = this.resolveMaxResponseBodySize();

        // HEAD / 204 / 304 没有响应体，其 Content-Length 描述的是对应实体而不是本次响应体：
        // 不能用于预检；服务端携带时 undici 还会一直等待并不存在的响应体，因此不进入读取，直接丢弃。
        if (options.method === 'HEAD' || response.statusCode === 204 || response.statusCode === 304) {
            this.discardBody(response);
            return Buffer.alloc(0);
        }

        if (maxRespBodySize !== undefined) {
            const contentLength = this.parseContentLength(response.headers['content-length']);
            if (contentLength !== undefined && contentLength > maxRespBodySize) {
                this.discardBody(response);
                throw new ResponseTooLargeError(maxRespBodySize, options, response.statusCode);
            }
        }

        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of response.body) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buffer.byteLength;
            if (maxRespBodySize !== undefined && total > maxRespBodySize) {
                this.discardBody(response);
                throw new ResponseTooLargeError(maxRespBodySize, options, response.statusCode);
            }
            chunks.push(buffer);
        }
        return Buffer.concat(chunks, total);
    }

    /**
     * 基于已读取（已受大小限制）的字节构造 Response，复用运行时的 blob/formData 解析逻辑。
     */
    private toFetchResponse(buffer: Buffer, response: Dispatcher.ResponseData): Response {
        const contentType = response.headers['content-type'];
        return new Response(buffer, {
            headers: typeof contentType === 'string' ? { 'content-type': contentType } : undefined
        });
    }

    /**
     * 读取响应体
     * @param response Undici 响应对象
     * @param options 请求选项
     */
    private async readResponseBody<T>(response: Dispatcher.ResponseData, options: HttpRequestOptions): Promise<T> {
        if (options.responseType === 'stream') {
            // undici 返回 BodyReadable (继承自 Node.js Readable)，流式响应由调用方自行消费，不受 maxResponseBodySize 限制
            return response.body as T;
        }

        try {
            const buffer = await this.readBodyWithLimit(response, options);
            const decoder = new TextDecoder();
            switch (options.responseType) {
                case 'text': {
                    return decoder.decode(buffer) as T;
                }
                case 'arraybuffer': {
                    return buffer as T;
                }
                case 'blob': {
                    return (await this.toFetchResponse(buffer, response).blob()) as T;
                }
                case 'formdata': {
                    return (await this.toFetchResponse(buffer, response).formData()) as T;
                }
                case 'json':
                default: {
                    // 按 axios 的默认兼容行为：空响应体或非 JSON 文本不应让成功状态码请求因为解析失败变成异常
                    const text = decoder.decode(buffer);
                    try {
                        return JSON.parse(text) as T;
                    } catch {
                        return text as T;
                    }
                }
            }
        } catch (error) {
            // 响应体超限错误需要原样抛出，保留错误码、文案与不可重试标记
            if (error instanceof ResponseTooLargeError) {
                throw error;
            }
            throw new Error(`Failed to read response body: ${ error instanceof Error ? error.message : String(error) }`);
        }
    }

    /**
     * 获取状态文本
     * @param statusCode 状态码
     */
    private getStatusText(statusCode: number): string {
        return STATUS_CODES[statusCode] || 'Unknown';
    }
}
