import type {
    HttpClientConfig,
    PartialHttpClientConfig
} from './types/index.js';
import {
    DEFAULT_HTTP_CLIENT_CONFIG,
    DEFAULT_LOGGING_CONFIG,
    DEFAULT_REQUEST_CONFIG,
    DEFAULT_SECURITY_CONFIG,
    MAX_DNS_CACHE_TTL
} from './const/index.js';

function omitNil<T extends object>(config?: Partial<T> | null): Partial<T> {
    if (!config) {
        return {};
    }

    return Object.fromEntries(
        Object.entries(config).filter(([, value]) => value !== undefined && value !== null)
    ) as Partial<T>;
}

/**
 * 合并配置
 * @param userConfig 用户配置
 * @returns 完整配置
 */
export function mergeConfig(userConfig: PartialHttpClientConfig = {}): HttpClientConfig {
    // 调用方常用 options?.xxx 或空值占位组装 Partial 配置，null/undefined 不能覆盖库内默认值。
    const normalizedUserConfig = userConfig ?? {};
    const securityConfig = omitNil(normalizedUserConfig.security);
    const loggingConfig = omitNil(normalizedUserConfig.logging);
    const requestConfig = omitNil(normalizedUserConfig.request);

    return {
        adapter: normalizedUserConfig.adapter ?? DEFAULT_HTTP_CLIENT_CONFIG.adapter,
        security: {
            ...DEFAULT_SECURITY_CONFIG,
            ...securityConfig
        },
        logging: {
            ...DEFAULT_LOGGING_CONFIG,
            ...loggingConfig
        },
        request: {
            ...DEFAULT_REQUEST_CONFIG,
            ...requestConfig
        }
    };
}

/**
 * 验证配置
 * @param config 配置
 * @throws {Error} 配置无效时抛出错误
 */
export function validateConfig(config: HttpClientConfig): void {
    // 验证适配器
    if (!['axios', 'undici'].includes(config.adapter)) {
        throw new Error(`Invalid adapter: ${ config.adapter }. Must be 'axios' or 'undici'.`);
    }

    // 验证安全配置
    if (config.security.dnsCacheTtl < 0) {
        throw new Error('DNS cache TTL must be non-negative.');
    }

    if (config.security.dnsCacheTtl > MAX_DNS_CACHE_TTL) {
        throw new Error(`DNS cache TTL must not exceed ${ MAX_DNS_CACHE_TTL }ms (24 hours) to prevent memory buildup.`);
    }

    // 验证请求配置
    if (config.request.timeout !== undefined && config.request.timeout <= 0) {
        throw new Error('Timeout must be positive.');
    }

    if (config.request.retries < 0) {
        throw new Error('Retries must be non-negative.');
    }

    if (config.request.retryDelay < 0) {
        throw new Error('Retry delay must be non-negative.');
    }

    if (config.request.maxRedirects < 0) {
        throw new Error('Max redirects must be non-negative.');
    }

    if (config.request.maxRequestBodySize !== -1 && config.request.maxRequestBodySize <= 0) {
        throw new Error('Max request body size must be positive or -1 (unlimited).');
    }

    if (config.request.maxResponseBodySize !== -1 && config.request.maxResponseBodySize <= 0) {
        throw new Error('Max response body size must be positive or -1 (unlimited).');
    }

    // 验证日志配置
    if (config.logging.bodyMaxLength <= 0) {
        throw new Error('Body max length must be positive.');
    }
}
