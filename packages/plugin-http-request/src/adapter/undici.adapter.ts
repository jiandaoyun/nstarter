/**
 * Undici 适配器实现
 */

import type {
    HttpRequestOptions,
    HttpResponse,
    ResponseType,
} from '../types';
import { HttpError } from '../types';
import { BaseHttpAdapter } from './base';
import undici, {
    Agent,
    ProxyAgent,
    type Dispatcher
} from 'undici';
import { STATUS_CODES } from 'http';
import { EClientAdapter } from '../const';
import { RedirectUtils } from '../utils';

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

            const data = await this.readResponseBody<T>(response, options.responseType);

            const httpResponse: HttpResponse<T> = {
                status: response.statusCode,
                statusText: this.getStatusText(response.statusCode),
                headers: this.normalizeHeaders(response.headers),
                data,
                config: options
            };

            this.ensureResponseBodySize(httpResponse, options.responseType);
            this.ensureSuccessStatus(httpResponse);

            return httpResponse;
        } catch (error: unknown) {
            if (timeoutState.timedOut) {
                throw new HttpError(
                    `timeout of ${ timeoutState.timeout }ms exceeded`,
                    'ECONNABORTED',
                    undefined,
                    undefined,
                    options
                );
            }
            throw this.handleUndiciError(error, options);
        } finally {
            timeoutState.cleanup();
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
            connect: {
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
            connect: {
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
     * 构建 Undici 请求选项
     */
    private buildUndiciOptions(
        options: HttpRequestOptions,
        headers: Record<string, string | string[]>,
        body: Dispatcher.DispatchOptions['body'],
        dispatcher?: Dispatcher,
        timeoutState?: RequestTimeoutState
    ): Parameters<typeof undici.request>[1] {
        const timeout = this.resolveUndiciTimeout(options);
        return {
            method: options.method as Dispatcher.HttpMethod,
            headers,
            body,
            bodyTimeout: timeout,
            headersTimeout: timeout,
            maxRedirections: this.requestConfig.maxRedirects,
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
     * 按 axios maxContentLength 行为限制非流式响应体大小。
     */
    private ensureResponseBodySize(response: HttpResponse, responseType?: ResponseType): void {
        if (responseType === 'stream') {
            return;
        }
        const maxResponseBodySize = this.requestConfig.maxResponseBodySize;
        if (
            typeof maxResponseBodySize !== 'number' ||
            !Number.isFinite(maxResponseBodySize) ||
            maxResponseBodySize <= 0
        ) {
            // NsHttpClient 会先做配置合并和校验；这里防御直接实例化 Adapter 的异常配置。
            return;
        }
        const bodySize = this.getBodySize(response.data);
        if (bodySize <= maxResponseBodySize) {
            return;
        }
        throw new HttpError(
            `maxContentLength size of ${ maxResponseBodySize } exceeded`,
            'ERR_BAD_RESPONSE',
            response.status,
            response,
            response.config
        );
    }

    /**
     * 计算已读取响应体的字节大小。
     */
    private getBodySize(body: any): number {
        if (body === undefined || body === null) {
            return 0;
        }
        if (Buffer.isBuffer(body)) {
            return body.byteLength;
        }
        if (body instanceof ArrayBuffer) {
            return body.byteLength;
        }
        if (ArrayBuffer.isView(body)) {
            return body.byteLength;
        }
        if (typeof Blob !== 'undefined' && body instanceof Blob) {
            return body.size;
        }
        if (typeof body === 'string') {
            return Buffer.byteLength(body);
        }
        return Buffer.byteLength(JSON.stringify(body));
    }

    /**
     * 读取响应体
     * @param response Undici 响应对象
     * @param responseType 响应类型
     */
    private async readResponseBody<T>(response: Dispatcher.ResponseData, responseType?: ResponseType): Promise<T> {
        try {
            switch (responseType) {
                case 'text': {
                    return (await response.body.text()) as T;
                }
                case 'arraybuffer': {
                    return Buffer.from(await response.body.arrayBuffer()) as T;
                }
                case 'stream': {
                    // undici 返回 BodyReadable (继承自 Node.js Readable)
                    return response.body as T;
                }
                case 'blob': {
                    return (await response.body.blob()) as T;
                }
                case 'formdata': {
                    return (await response.body.formData()) as T;
                }
                case 'json': {
                    return await this.readJsonResponseBody<T>(response);
                }
                default: {
                    const text = await response.body.text();
                    try {
                        return JSON.parse(text) as T;
                    } catch {
                        // 如果不是有效的 JSON，返回原文本
                        return text as T;
                    }
                }

            }
        } catch (error) {
            throw new Error(`Failed to read response body: ${ error instanceof Error ? error.message : String(error) }`);
        }
    }

    /**
     * 按 axios 的默认兼容行为读取 JSON 响应。
     * 空响应体或非 JSON 文本不应让成功状态码请求因为解析失败变成异常。
     */
    private async readJsonResponseBody<T>(response: Dispatcher.ResponseData): Promise<T> {
        const text = await response.body.text();
        if (!text) {
            return text as T;
        }

        try {
            return JSON.parse(text) as T;
        } catch {
            return text as T;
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
