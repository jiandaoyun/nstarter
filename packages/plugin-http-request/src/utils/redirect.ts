import type {
    HttpRequestOptions,
    HttpResponse
} from '../types';

/**
 * 交给调用方跟跳的状态码，与 undici 的 redirectableStatusCodes 一致。
 * 304 表示未修改，305 表示改走代理，306 已废弃，这三类不跟。
 */
const REDIRECT_STATUS: ReadonlySet<number> = new Set([
    300,
    301,
    302,
    303,
    307,
    308
]);

/**
 * 判断状态码是否需要跟跳。
 * @param status HTTP 状态码
 */
export function isRedirectStatus(status: number): boolean {
    return REDIRECT_STATUS.has(status);
}

/**
 * 根据响应里的 Location 构造下一跳请求。
 * 没有 Location 时返回 undefined，调用方把当前 3xx 原样返回。
 * 请求头清理：始终去掉 host；303 去掉 content-*；
 * 跨域请求去掉 authorization、cookie、proxy-authorization。
 * @param options 当前这一跳的请求
 * @param response 当前这一跳的响应
 */
export function buildRedirectOptions(
    options: HttpRequestOptions,
    response: HttpResponse
): HttpRequestOptions | undefined {
    const location = response.headers?.location;
    if (!location) {
        return;
    }
    const status = response.status;
    const currentUrl = new URL(options.url);
    const nextUrl = new URL(location, currentUrl);
    const headers = { ...options.headers };
    const crossOrigin = currentUrl.origin !== nextUrl.origin;
    // 清理请求头
    for (const key of Object.keys(headers)) {
        const name = key.toLowerCase();
        if (
            name === 'host'
            || (status === 303 && name.startsWith('content-'))
            || (crossOrigin && (name === 'authorization' || name === 'cookie' || name === 'proxy-authorization'))
        ) {
            delete headers[key];
        }
    }
    const nextOptions: HttpRequestOptions = {
        ...options,
        url: nextUrl.toString(),
        params: undefined,
        headers,
        meta: options.meta ? { ...options.meta } : undefined
    };
    // 清理 meta 中的正向代理信息
    if (nextOptions.meta) {
        delete nextOptions.meta.__forwardProxy;
    }
    if (status === 303 && options.method !== 'HEAD') {
        nextOptions.method = 'GET';
        nextOptions.body = undefined;
    }
    return nextOptions;
}
