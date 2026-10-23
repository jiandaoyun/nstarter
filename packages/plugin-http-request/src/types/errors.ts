/**
 * 错误类型定义
 */

import type { HttpRequestOptions, HttpResponse } from './request_response';

/**
 * HTTP 错误
 */
export class HttpError extends Error {
    /**
     * @param message 错误信息
     * @param code 错误码
     * @param status HTTP 状态码
     * @param response 响应（不应携带不再需要的大体积响应体）
     * @param request 请求选项
     * @param retriable 是否允许重试，默认 true；重试无法改变结果的确定性失败应传 false
     */
    constructor(
        message: string,
        public readonly code: string,
        public readonly status?: number,
        public readonly response?: HttpResponse,
        public readonly request?: HttpRequestOptions,
        public readonly retriable = true
    ) {
        super(message);
        this.name = 'HttpError';
        Error.captureStackTrace(this, this.constructor);
    }
}

/**
 * 响应体超过 maxResponseBodySize 限制的错误。
 *
 * - 错误码与文案对齐 axios 的 maxContentLength（ERR_BAD_RESPONSE）。
 * - 重试不会改变响应体大小，因此标记为不可重试，避免每次重试都重复下载。
 * - 不携带 response：仅保留状态码，防止超限数据随错误对象存活（与 axios 抛出该错误时一致）。
 */
export class ResponseTooLargeError extends HttpError {
    /**
     * @param maxResponseBodySize 响应体大小上限
     * @param request 请求选项
     * @param status 响应状态码（未知时不传）
     */
    constructor(
        public readonly maxResponseBodySize: number,
        request: HttpRequestOptions,
        status?: number
    ) {
        super(
            `maxContentLength size of ${ maxResponseBodySize } exceeded`,
            'ERR_BAD_RESPONSE',
            status,
            undefined,
            request,
            false
        );
    }
}

/**
 * 整次请求超时错误
 */
export class RequestTimeoutError extends HttpError {
    /**
     * @param timeout 整次请求的超时时间（毫秒）
     * @param request 请求选项
     * @param cause 底层错误
     */
    constructor(
        public readonly timeout: number | undefined,
        request: HttpRequestOptions,
        public readonly cause?: unknown
    ) {
        // cause 保留底层错误，调用方可以据此判断超时发生在哪个阶段, 比如TCP 建连阶段超时为 UND_ERR_CONNECT_TIMEOUT
        super(
            `timeout of ${ timeout }ms exceeded`,
            'ECONNABORTED',
            undefined,
            undefined,
            request
        );
    }
}

/**
 * 安全验证错误
 */
export class SecurityError extends Error {
    constructor(
        message: string,
        public readonly code: string,
        public readonly url?: string
    ) {
        super(message);
        this.name = 'SecurityError';
        Error.captureStackTrace(this, this.constructor);
    }
}

