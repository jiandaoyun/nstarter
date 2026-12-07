# Changelog

## 0.2.0

- 升级 OpenTelemetry NodeSDK 和 instrumentation 至 0.301.2，要求 `nstarter-core >=1.4.0 <2.0.0`
- 跟踪组件迁移至 `@opentelemetry/sdk-trace` 3.1，下游自定义 `SimpleSpanProcessor` 时使用 `{ exporter }` 参数
- 修复 `@span` 装饰方法的实例绑定，以及延迟回调错误未记录到 span 的问题

## 0.1.2
- feature: 丰富 `span` 装饰器的功能，支持传入 `baggage` 和 `attributes`
- feature: 添加 `CustomBaggageSpanProcessor` 用于baggage到span attributes的传播

## 0.1.1
- 修复 `span` 创建后未设置上下文导致无法正确形成父子关系的问题

## 0.1.0

- 基于 OpenTelemetry NodeSDK 提供 `TraceSDK` 用于观测组件管理
- 提供 `span` 装饰器封装，用于标记跟踪类方法执行
- 提供实验性 `NStarterInstrumentation` 对 nstarter 中的 service 方法实现自动跟踪观测
