# Changelog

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
