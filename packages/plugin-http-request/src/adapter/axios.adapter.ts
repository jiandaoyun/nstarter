/**
 * Axios 适配器实现
 */

import type {
    HttpRequestOptions,
    HttpResponse,
    ProxyConfig
} from '../types/index.js';
import {
    HttpError,
    ResponseTooLargeError
} from '../types/index.js';
import { BaseHttpAdapter } from './base.js';
import type {
    AxiosProgressEvent,
    AxiosProxyConfig,
    AxiosRequestConfig
} from 'axios';
import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';
import * as https from 'https';
import {
    MAX_RESPONSE_SIZE_TOLERANCE_RATIO,
    EClientAdapter
} from '../const/index.js';
import { RedirectUtils } from '../utils/index.js';


/**
 * Axios 适配器
 */
export class AxiosAdapter extends BaseHttpAdapter {
    public readonly name = EClientAdapter.axios as const;

    /**
     * 检查 Axios 是否可用
     */
    public isAvailable(): boolean {
        return !!axios;
    }

    /**
     * 发送请求
     * @param options 请求选项
     */
    protected async sendRequest<T>(options: HttpRequestOptions): Promise<HttpResponse<T>> {
        if (!this.isAvailable()) {
            throw new Error('Axios is not available. Please install it: npm install axios');
        }

        const url = this.buildUrl(options.url, options.params);
        const timeout = options.timeout ?? this.requestConfig.timeout;
        const axiosConfig = this.buildAxiosConfig(options, url);
        const signalState = this.buildAxiosSignals(axiosConfig, options, timeout);

        try {
            const startTime = Date.now();
            const axiosResponse = await axios(axiosConfig);
            const duration = Date.now() - startTime;

            this.logger?.debug('HTTP request completed', {
                method: options.method,
                url,
                status: axiosResponse.status,
                duration
            });

            // 转换为标准响应格式
            const response: HttpResponse<T> = {
                status: axiosResponse.status,
                statusText: axiosResponse.statusText,
                headers: this.normalizeHeaders(axiosResponse.headers),
                data: axiosResponse.data,
                config: options
            };

            return response;
        } catch (error: any) {
            throw signalState.abortError() ?? this.handleAxiosError(error, options);
        } finally {
            signalState.cleanup();
        }
    }

    /**
     * 创建整次请求超时与响应体超限两个中止信号，合并后写入 axiosConfig（原地修改）。
     * 返回 catch 中还原中止原因的 abortError（非本方法中止时返回 undefined），以及 finally 中清理定时器的 cleanup。
     */
    private buildAxiosSignals(axiosConfig: AxiosRequestConfig, options: HttpRequestOptions, timeout?: number): {
        abortError: () => HttpError | undefined,
        cleanup: () => void
    } {
        // maxRedirects 为 0 时 axios 使用原生 http 而不是 follow-redirects。
        // 原生 timeout 是套接字空闲超时，在比如持续上传的场景下会被不断重置，需要使用中止信号来结束请求。
        const deadline = this.createDeadline(timeout);
        const bodySizeGuard = this.createBodySizeGuard(options);
        const signals = [deadline.signal, bodySizeGuard.signal].filter((item): item is AbortSignal => !!item);
        axiosConfig.signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
        axiosConfig.onDownloadProgress = bodySizeGuard.onDownloadProgress;

        return {
            abortError: () => {
                if (deadline.timedOut()) {
                    return new HttpError(
                        `timeout of ${ timeout }ms exceeded`,
                        'ECONNABORTED',
                        undefined,
                        undefined,
                        options
                    );
                }
                if (bodySizeGuard.exceeded()) {
                    return new ResponseTooLargeError(this.requestConfig.maxResponseBodySize, options);
                }
                return undefined;
            },
            cleanup: deadline.cleanup
        };
    }

    /**
     * 创建 Content-Length 预检。
     *
     * axios 的 Node http 适配器只按已收到的分块累计 maxContentLength，响应头已声明超限时仍会下载到上限才中断。
     * 这里借助 onDownloadProgress 的 total（响应头 Content-Length），在首个分块到达时就中止请求。
     * - 无 Content-Length（chunked）时不触发，由 axios 的分块累计兜底；
     * - stream 响应不启用，避免额外插入转换流；
     * - total 是线上字节，对几乎不可压缩的 gzip 响应可能略大于解压后的大小，
     *   因此比较时保留 MAX_RESPONSE_SIZE_TOLERANCE_RATIO 的容差。
     */
    private createBodySizeGuard(options: HttpRequestOptions): {
        signal?: AbortSignal,
        onDownloadProgress?: (event: AxiosProgressEvent) => void,
        exceeded: () => boolean
    } {
        const maxRespBodySize = this.resolveMaxResponseBodySize();
        if (options.responseType === 'stream' || maxRespBodySize === undefined) {
            return { exceeded: () => false };
        }

        const controller = new AbortController();
        let exceeded = false;
        return {
            signal: controller.signal,
            onDownloadProgress: (event) => {
                if (typeof event.total === 'number' && event.total > maxRespBodySize + Math.ceil(maxRespBodySize * MAX_RESPONSE_SIZE_TOLERANCE_RATIO)) {
                    exceeded = true;
                    controller.abort();
                }
            },
            exceeded: () => exceeded
        };
    }

    /**
     * 构建 Axios 配置
     * @param options 请求选项
     * @param url 完整 URL
     */
    private buildAxiosConfig(options: HttpRequestOptions, url: string): AxiosRequestConfig {
        const axiosConfig: AxiosRequestConfig = {
            method: options.method.toLowerCase(),
            url,
            headers: options.headers || {},
            maxRedirects: this.requestConfig.maxRedirects,
            validateStatus: (status: number) => {
                return (status >= 200 && status < 300) || status === 304 || RedirectUtils.isRedirectStatus(status);
            },
            maxContentLength: this.requestConfig.maxResponseBodySize,
            maxBodyLength: this.requestConfig.maxRequestBodySize,
            httpsAgent: new https.Agent({
                rejectUnauthorized: this.securityConfig.rejectUnauthorized
            })
        };
        const timeout = options.timeout ?? this.requestConfig.timeout;
        if (timeout !== undefined) {
            axiosConfig.timeout = timeout;
        }

        // 设置请求体
        if (options.body !== undefined) {
            axiosConfig.data = options.body;
        }

        // 设置响应类型
        if (options.responseType) {
            axiosConfig.responseType = options.responseType;
        }

        // 配置代理
        this.configureAxiosProxy(axiosConfig, options);

        return axiosConfig;
    }

    /**
     * 配置 Axios 代理
     * @param axiosConfig Axios 配置对象
     * @param options 请求选项
     */
    private configureAxiosProxy(axiosConfig: AxiosRequestConfig, options: HttpRequestOptions): void {
        // 设置代理（全局配置）
        if (this.requestConfig.proxy) {
            axiosConfig.proxy = this.buildProxyConfig(this.requestConfig.proxy);
        } else {
            // 显式的禁用代理, 防止axios默认从环境变量中 HTTP_PROXY、HTTPS_PROXY 读取代理配置. 
            axiosConfig.proxy = false;
        }

        // 设置正向代理（如果请求元数据中包含代理信息）
        const forwardProxyMeta = options.meta?.__forwardProxy;
        if (forwardProxyMeta) {
            this.applyForwardProxy(axiosConfig, forwardProxyMeta);
        }
    }

    /**
     * 应用正向代理配置
     * @param axiosConfig Axios 配置对象
     * @param forwardProxyMeta 正向代理元数据
     */
    private applyForwardProxy(
        axiosConfig: AxiosRequestConfig,
        forwardProxyMeta: { proxyUrl: string, isHttps: boolean }
    ): void {
        const { proxyUrl, isHttps } = forwardProxyMeta;

        if (isHttps) {
            // HTTPS 请求使用 HttpsProxyAgent，并应用证书校验配置
            axiosConfig.httpsAgent = new HttpsProxyAgent(proxyUrl as `https://${ string }`, {
                rejectUnauthorized: this.securityConfig.rejectUnauthorized
            });
            axiosConfig.proxy = false;
            this.logger?.debug('Using HttpsProxyAgent for HTTPS request', {
                proxyUrl,
                rejectUnauthorized: this.securityConfig.rejectUnauthorized
            });
        } else {
            // HTTP 请求直接设置 proxy
            const parsedProxyUrl = new URL(proxyUrl);
            axiosConfig.proxy = {
                host: parsedProxyUrl.hostname,
                port: Number(parsedProxyUrl.port),
                protocol: 'http'
            };

            // 处理代理认证
            if (parsedProxyUrl.username && parsedProxyUrl.password) {
                axiosConfig.proxy.auth = {
                    username: decodeURIComponent(parsedProxyUrl.username),
                    password: decodeURIComponent(parsedProxyUrl.password)
                };
            }

            this.logger?.debug('Using proxy for HTTP request', {
                host: axiosConfig.proxy.host,
                port: axiosConfig.proxy.port
            });
        }
    }

    /**
     * 处理 Axios 错误
     * @param error 错误对象
     * @param options 请求选项
     */
    private handleAxiosError(error: any, options: HttpRequestOptions): HttpError {
        // axios 没有为 maxContentLength 超限提供专用错误码（与 5xx 共用 ERR_BAD_RESPONSE），
        // 只能靠固定的消息前缀识别，识别后转成不可重试的 ResponseTooLargeError。
        if (error.isAxiosError && error.code === 'ERR_BAD_RESPONSE' && error.message.startsWith('maxContentLength size of')) {
            return new ResponseTooLargeError(this.requestConfig.maxResponseBodySize, options);
        }

        if (error.isAxiosError) {
            return new HttpError(
                error.message,
                error.code || 'AXIOS_ERROR',
                error.response?.status,
                error.response ? {
                    status: error.response.status,
                    statusText: error.response.statusText,
                    headers: this.normalizeHeaders(error.response.headers),
                    data: error.response.data,
                    config: options
                } : undefined,
                options
            );
        }

        return new HttpError(
            error.message || 'Unknown error',
            'UNKNOWN_ERROR',
            undefined,
            undefined,
            options
        );
    }

    /**
     * 构建代理配置
     * @param proxy 代理配置
     */
    private buildProxyConfig(proxy: ProxyConfig): AxiosProxyConfig {
        const config: AxiosProxyConfig = {
            host: proxy.host,
            port: proxy.port,
            protocol: proxy.protocol
        };

        if (proxy.auth) {
            config.auth = {
                username: proxy.auth.username,
                password: proxy.auth.password
            };
        }

        return config;
    }

    /**
     * 按墙钟时间中止请求，到点后 timedOut 为 true
     * @param timeout 超时时间，单位毫秒
     * @returns 中止信号、是否超时、清理函数
     */
    private createDeadline(timeout?: number): {
        signal?: AbortSignal,
        timedOut: () => boolean,
        cleanup: () => void
    } {
        if (typeof timeout !== 'number' || !Number.isFinite(timeout) || timeout <= 0) {
            return {
                timedOut: () => false,
                cleanup: () => undefined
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
            timedOut: () => timedOut,
            cleanup: () => clearTimeout(timer)
        };
    }
}
