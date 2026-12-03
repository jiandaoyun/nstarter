import type {
    HttpClientConfig,
    LoggingConfig,
    RequestConfig,
    SecurityConfig
} from '../types/index.js';
import { EClientAdapter } from './enum.const.js';
import { DEFAULT_DNS_CACHE_TTL, DEFAULT_DNS_CACHE_MAX_SIZE } from './dns.const.js';

/**
 * DNS 缓存最大 TTL（毫秒）- 5 分钟
 * 避免过长的缓存时间导致内存积压
 */
export const MAX_DNS_CACHE_TTL = 5 * 60 * 1000; // 300000ms (5 分钟)

/**
 * 默认安全配置
 */
export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
    rejectUnauthorized: true,
    enableDnsValidation: false,
    enableIpValidation: false,
    allowPrivateIp: false,
    whitelist: [],
    blacklist: [],
    dnsCacheTtl: DEFAULT_DNS_CACHE_TTL,
    dnsCacheMaxSize: DEFAULT_DNS_CACHE_MAX_SIZE
};

/**
 * 默认日志配置
 */
export const DEFAULT_LOGGING_CONFIG: LoggingConfig = {
    enabled: true,
    logRequestBody: true,
    logResponseBody: true,
    bodyMaxLength: 1024 * 1024 // 1MB
};

/**
 * 默认请求配置
 */
export const DEFAULT_REQUEST_CONFIG: RequestConfig = {
    retries: 0,
    retryDelay: 1000, // 1 秒
    maxRedirects: 5,
    maxRequestBodySize: 10 * 1024 * 1024, // 10MB
    maxResponseBodySize: 50 * 1024 * 1024 // 50MB
};

/**
 * 响应体大小预检的线上长度容差比例。
 * axios 的 onDownloadProgress.total 是压缩后的 Content-Length，而 maxContentLength 按解压后计数；
 * 不可压缩数据经 gzip 等压缩后可能略大于解压大小，预检仅在超过上限该比例时提前中止。
 */
export const MAX_RESPONSE_SIZE_TOLERANCE_RATIO = 0.01;

/**
 * 默认 HTTP 客户端配置
 */
export const DEFAULT_HTTP_CLIENT_CONFIG: HttpClientConfig = {
    adapter: EClientAdapter.axios,
    security: DEFAULT_SECURITY_CONFIG,
    logging: DEFAULT_LOGGING_CONFIG,
    request: DEFAULT_REQUEST_CONFIG
};
