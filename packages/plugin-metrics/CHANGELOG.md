# Changelog

## 0.5.0

* Prometheus 客户端由 `prom-client` 迁移至 `@prometheus-io/client` 0.16.1。
* 新增指标采集、导出和 ESM/CJS 共用注册表的原生测试。

### Breaking changes

* 带标签的指标类型需指定标签名或由 `labelNames` 推断，例如 `Counter<'route'>`。

## 0.4.0

* 升级 nstarter-core -> 1.2.0
  - 运行时环境 Node.js >= 20.16.0
  - TypeScript -> 5.x
* 组件升级
  - prom-client -> 15.1.3
* 支持 `commonJs` + `esModule`

## 0.3.0

* 升级 nstarter 框架，适配 nstarter-core 1.0
* 升级基础包依赖

### Breaking
* 升级 Node.js 版本要求 >= 18.12.0
* 升级 typescript -> 4.9.5

## 0.2.1

* fix: 补充 metricsView 请求路由的 promise 处理

## 0.2.0

* 升级 prom-client -> 14.0.x
* breaking: 抛出 LabelValues 取代 labelValue
* breaking: 各指标类型需要通过泛型定义标签类型
* breaking: metrics() 方法返回结果改为 promise
