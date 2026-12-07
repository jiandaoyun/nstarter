# Changelog

* 0.2.0
    * 基础框架组件升级
        - Node.js >= 24.22.3
        - npm >= 11.19.1
        - nstarter-core >= 1.4.0 且 < 2.0.0
    * 组件依赖升级
        - `axios` -> `^1.21.1`
        - `undici` -> `^8.14.0`
        - `https-proxy-agent` -> `^9.1.0`（HTTPS 正向代理）
        - `lru-cache` -> `^11.5.4`（DNS 缓存）
        - `escape-string-regexp` -> `^5.0.0`（域名匹配）
    * Undici 等待连接时，整次请求超时会立即取消请求
        - 原先检查 `cause.code` 的调用方应改用外层 `error.code` 判断超时类型
        - 整次请求超时先到时，`error.code` 为 `ECONNABORTED`，`error.cause.name` 为 `AbortError`
        - 连接器先报告建连超时时，`error.code` 仍为 `UND_ERR_CONNECT_TIMEOUT`

* 0.1.15
    * `maxRequestBodySize` 和 `maxResponseBodySize` 支持 `-1` 表示不限制大小.

* 0.1.14
    * `undici` 适配器的整次请求超时附加底层错误信息. 
* 0.1.13
    * 第三方请求库不再自行跟跳 3XX，由客户端逐跳重新做 SSRF 校验，避免重定向绕过防护.
    * `undici` 适配器的 `maxResponseBodySize` 改为下载期限制：预检 `Content-Length` 并逐分块累计字节数，超限立即中断，不再先读入内存再比较；`axios` 适配器同步补充 `Content-Length` 预检.
    * 新增 `HttpError` 子类 `ResponseTooLargeError`（错误码与文案不变，不再携带 `response`），`HttpError` 新增 `retriable` 属性（默认 `true`），为 `false` 时不再重试，响应体超限不再重试.
    * 修复 `undici` 适配器在 HEAD / 204 / 304 携带 `Content-Length` 时挂起，以及请求结束后未关闭 `Agent` / `ProxyAgent` 的问题.

* 0.1.11
    * 去掉 DNS 校验通过后自动补充 `Host` 头的重绑定防护逻辑，避免非默认端口请求被改写为裸域名后命中错误网关路由.

* 0.1.10
    * `undici` 适配器对非流式请求补齐整次请求总耗时 timeout，避免慢速分块响应绕过业务超时预算.

* 0.1.9
    * 正向代理场景下按实际路由决定 DNS 校验策略，走代理且未命中 `no_proxy` 时跳过目标域名本机 DNS 校验，避免代理出网环境被本机 DNS 解析失败阻塞.
    * 保留 `no_proxy` 直连请求的 DNS 校验与 IP 字面量目标的安全校验，并补充代理模式下的 SSRF 防护边界说明.

* 0.1.8
    * DNS 校验自动补充 `host` 头时使用小写字段名，并尊重调用方已传入的 `host` / `Host`，避免重复 Host 头导致回调请求失败.
    * 忽略用户配置中的 `null` / `undefined`，避免覆盖 HTTP 客户端默认配置导致 `undici` 响应体大小校验误报.

* 0.1.7
    * `undici` 适配器在 Node 环境下将 `arraybuffer` 响应转换为 `Buffer`，统一 Node 环境行为.
    * 补充 `escape-string-regexp@^4.0.0` 依赖声明.

* 0.1.6
    * `undici` 适配器补充 `maxResponseBodySize` 响应体大小限制，错误文案对齐 `axios` 的 `maxContentLength`.

* 0.1.5
    * 修复 `undici` 适配器会将非 plain object 请求体误序列化为 JSON 的问题.
    * `URLSearchParams`、`Buffer`、流式请求体与类实例将原样传递给 `undici`.
    * 统一 `axios` 与 `undici` 适配器非 2xx 响应处理行为，按请求失败抛出 `HttpError`.

* 0.1.4
    * 升级 `axios` 至 `^1.15.0`，修复 `CVE-2026-40175` header injection gadget chain 风险.
    * 同步修复 `axios` 旧版本的 `NO_PROXY` 主机名规范化绕过导致的 SSRF 风险.
    * 升级 `undici` 至 `^6.25.0`，修复 v6 线 HTTP 与 WebSocket 相关安全风险.

* 0.1.3
    * 修复 `dns` 解析在 `ACK` 等带集群后缀的环境会 `ENOTFOUND`.
    * 默认配置关闭 `ip` 与 `dns` 校验.

* 0.1.2
    * 流处理修复

* 0.1.1
    * IForwardProxy补充默认值

* 0.1.0
    * Initial release.
