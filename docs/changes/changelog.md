---
title: "变更记录"
---

## 未发布

> [!NOTE]
> 为后续兼容原生 ESM，各包升级时逐步为源码中的相对导入和再导出补全 `.js` 后缀。

### CI 构建环境

* CI 切换至 Dockerfile 1.20 稳定语法，移除 `-labs`。使用内置 BuildKit 时，建议 Docker Engine 29.1+。
* 文档站运行镜像升级至 `nginx:1.30.8-alpine`。

### 工程启动器

#### 新特性

* 部署支持预填工程参数、选装模块和安装策略。模板详情支持查询默认模块和模块依赖，并校验选装组合。
* 提供中英文离线使用指南，部署和模板查询支持 JSON 结果。
* 工程升级支持预览依赖变更，提供简短终端摘要及可保存的文本或 JSON 报告，附上游模板引用。
* `add module` 支持向已有工程追加模块独立文件，预检目录及文件冲突，并报告共享代码、配置和依赖声明的位置。

#### 命令变更

* 列出缓存模板时，将 `list` 或 `ls` 替换为 `get templates`。
* 自动化部署脚本中，将 `-y` 或 `--yes` 替换为 `--non-interactive`，并显式传入 `--install` 或 `--no-install`。

### 扩展包升级

#### nstarter-lock v0.5.0

* 升级 `redis-semaphore` 至 6.0.0，使用方需将 `ioredis` 升至 6.1.0 或更高的 6.x 版本，Redis 服务端需达到 6.2。
* 基础环境要求为 Node.js >= 24.22.3、npm >= 11.19.1。

#### nstarter-kafka v0.1.0-alpha.1

* 首次预发布 Kafka 插件，基于 `@confluentinc/kafka-javascript` 1.11.0，支持 SASL 认证、按 topic 发送消息，以及创建回调消费和主动拉取消费客户端。

#### nstarter-rabbitmq v0.11.0

* 移除 `async-retry` 依赖，消费者本地重试的 `retry` 事件现在传递上一次处理失败的异常。
* 升级 `amqp-connection-manager` 至 5.0.1、`amqplib` 至 2.4.3，采用 `amqplib` 自带的类型声明。
* `heartbeatInterval: 0` 现在会关闭心跳。此前依赖服务端建议值的项目需显式配置正数秒数。
* 基础环境要求为 Node.js >= 24.22.3、npm >= 11.19.1，使用方需将 `nstarter-core` 升至 1.4.0 或更高的 1.x 版本。

#### nstarter-http-request v0.2.0

* 组件依赖升级
    - `axios` -> `1.21.1`
    - `undici` -> `8.14.0`
    - `https-proxy-agent` -> `9.1.0`（HTTPS 正向代理）
    - `lru-cache` -> `11.5.4`（DNS 缓存）
    - `escape-string-regexp` -> `5.0.0`（域名匹配）
* Undici 在等待连接时也会按整次请求的超时设置取消请求。依赖 `cause.code` 判断超时的调用方，请改查外层 `error.code`：整次请求超时为 `ECONNABORTED`，连接器先报告建连超时为 `UND_ERR_CONNECT_TIMEOUT`。
* 基础环境要求为 Node.js >= 24.22.3、npm >= 11.19.1，使用方需将 `nstarter-core` 升至 1.4.0 或更高的 1.x 版本。

#### nstarter-grpc v0.7.0

* 升级 `@grpc/grpc-js` 至 1.14.7、`@grpc/proto-loader` 至 0.8.1。
* 基础环境要求为 Node.js >= 24.22.3、npm >= 11.19.1，使用方需将 `nstarter-core` 升至 1.4.0 或更高的 1.x 版本。

## 2026-04 变更记录

- ![nstarter-http-request](https://img.shields.io/badge/nstarter--http--request-v0%2E1%2E4-orange?logo=npm&style=flat)

### 扩展包升级

#### nstarter-http-request v0.1.4

* 安全依赖升级
    - 升级 `axios` -> `1.15.0`
    - 升级 `undici` -> `6.25.0`
    - 修复 `CVE-2026-40175` header injection gadget chain 风险
    - 同步修复 `axios` 旧版本的 `NO_PROXY` 主机名规范化绕过导致的 SSRF 风险
    - 修复 `undici` v6 线 HTTP 与 WebSocket 相关安全风险


## 2025-10 变更记录

- ![nstarter-mongodb](https://img.shields.io/badge/nstarter--mongodb-v0%2E7%2E1-orange?logo=npm&style=flat)

### 扩展包升级

#### nstarter-mongodb v0.7.1

* 启用 stable API 支持 (非严格模式)
    - 支持通过 `useStableAPI` 配置参数控制是否使用 stable API
    - 此功能需配合 Mongodb 5.0+ 版本使用


## 2025-09 变更记录

- ![nstarter-core](https://img.shields.io/badge/nstarter--core-v1%2E3%2E0-orange?logo=npm&style=flat)
- ![nstarter-cli](https://img.shields.io/badge/nstarter--cli-v1%2E1%2E0-orange?logo=npm&style=flat)
- ![nstarter-mongodb](https://img.shields.io/badge/nstarter--mongodb-v0%2E7%2E0-orange?logo=npm&style=flat)
- ![nstarter-grpc](https://img.shields.io/badge/nstarter--grpc-v0%2E6%2E0-orange?logo=npm&style=flat)
- ![nstarter-rabbitmq](https://img.shields.io/badge/nstarter--rabbitmq-v0%2E10%2E0-orange?logo=npm&style=flat)
- ![nstarter-redis](https://img.shields.io/badge/nstarter--redis-v0%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter-lock](https://img.shields.io/badge/nstarter--lock-v0%2E4%2E0-orange?logo=npm&style=flat)

### 核心变更

* 基础框架组件升级
    - 升级 Node.js 版本要求 >= 22.19.0
    - inversify 升级至 v7.x
    - uuid 升级至 v11.1.0

:::info

- 关于对 eslint v9 的兼容性说明

   EsLint v9.x 已经将配置格式调整为新的 flat config 形式，移除了对 legacy 版本的兼容性。
   但上游项目 eslint-config-alloy 似乎并没有计划适配 eslint v9。
   因此，eslint-config-nstarter` 继续维持 v8 版本逻辑，暂不支持 v9 版本。
:::

#### nstarter-core v1.3.0

* 基础框架组件升级
  - 升级 Node.js 版本要求 >= 22.19.0
  - 兼容 express 4.x & 5.x
* inversify 升级至 v7.x
  - 变更说明：https://inversify.io/docs/guides/migrating-from-v6/
  - 对于 inject 过程，默认不再带有对基类的隐式逻辑
  - injectable 行为变更，注入时机调整为在 service / component / controller 装饰器执行过程
* uuid 升级至 v11.1.0


### 开发工具升级


#### nstarter-cli v1.1.0

* 升级 nstarter-core -> 1.3.0
    - 运行时环境 Node.js >= 22.19.0
* CLI 基础依赖升级


### 扩展包升级

#### nstarter-mongodb v0.7.0

* 升级 nstarter-core -> 1.3.0
  - 运行时环境 Node.js >= 22.19.0
* 升级 mongoose 依赖 -> 8.18.0
  - 驱动升级至 6.x, 支持 Mongodb 8.0 新特性
  - 主要影响
    - 移除 `count()` 方法，使用 `countDocuments()` 替代
    - 移除过时的 `ssl` 系列配置参数，使用 `tls` 配置替代
  > 兼容说明 https://mongoosejs.com/docs/migrating_to_8.html

#### nstarter-grpc v0.6.0

* 组件升级
    - @grpc/proto-loader -> 0.8.0
    - @grpc/grpc-js -> 1.14.0

#### nstarter-rabbitmq v0.10.0

* 组件升级
    - amqplib -> 0.10.9

#### nstarter-redis v0.4.0

* 升级 ioredis -> 5.7.0
  - 兼容 redis 版本 2.6.12 ~ latest

#### nstarter-lock v0.4.0

* 组件依赖升级
  - ioredis -> 5.7.0
  - redis-semaphore -> 5.6.2
    > changelog: https://github.com/swarthy/redis-semaphore/blob/master/CHANGELOG.md



## 2025-03 变更记录

- ![nstarter-otel-trace](https://img.shields.io/badge/nstarter--core-v0%2E1%2E0-orange?logo=npm&style=flat)

### 更新内容

#### nstarter-otel-trace v0.1.0

* 基于 OpenTelemetry NodeSDK 提供 `TraceSDK` 用于观测组件管理
* 提供 `span` 装饰器封装，用于标记跟踪类方法执行
* 提供实验性 `NStarterInstrumentation` 对 nstarter 中的 service 方法实现自动跟踪观测


#### 其他变更

* 移除基于 ElasticAPM 实现的观测组件 `nstarter-apm`，相关 npm 包标记为弃用状态，后续不再维护。


## 2024-08 变更记录

- ![nstarter-core](https://img.shields.io/badge/nstarter--core-v1%2E2%2E0-orange?logo=npm&style=flat)
- ![nstarter-tsconfig](https://img.shields.io/badge/nstarter--tsconfig-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-config](https://img.shields.io/badge/nstarter--config-v0%2E3%2E0-orange?logo=npm&style=flat)
- ![nstarter-apm](https://img.shields.io/badge/nstarter--apm-v0%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter-entity](https://img.shields.io/badge/nstarter--entity-v0%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter-grpc](https://img.shields.io/badge/nstarter--grpc-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-lock](https://img.shields.io/badge/nstarter--lock-v0%2E3%2E0-orange?logo=npm&style=flat)
- ![nstarter-metrics](https://img.shields.io/badge/nstarter--metrics-v0%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter-mongodb](https://img.shields.io/badge/nstarter--mongodb-v0%2E6%2E1-orange?logo=npm&style=flat)
- ![nstarter-rabbitmq](https://img.shields.io/badge/nstarter--rabbitmq-v0%2E9%2E0-orange?logo=npm&style=flat)
- ![nstarter-redis](https://img.shields.io/badge/nstarter--redis-v0%2E3%2E0-orange?logo=npm&style=flat)
- ![nstarter-circular](https://img.shields.io/badge/nstarter--circular-v0%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter-eslint-config](https://img.shields.io/badge/nstarter--eslint--config-v4%2E0%2E1-orange?logo=npm&style=flat)
- ![nstarter](https://img.shields.io/badge/nstarter-v0%2E7%2E0-orange?logo=npm&style=flat)


### 核心变更

* 基础框架组件升级
    - 升级 Node.js 版本要求 >= 20.16.0
    - 升级 TypeScript -> 5.5.4
* 支持 `commonJs` + `esModule`


#### nstarter-core v1.2.0

* 基础框架依赖组件升级


#### nstarter-tsconfig v0.5.0

* 引入 `${configDir}` 模板变量，支持注入上下文工程实际路径
* 面向 `esModule` 与 `commonJs` 场景分别提供模板配置，支撑 Hybrid package 生成
* 升级规范至 es2022+

**Breaking changes**

* 要求 Typescript 版本 >= 5.5

**Issues**
* ES2022 额外规定了类属性的初始化顺序行为，与 TypeScript 原有行为有差异
    - https://github.com/microsoft/TypeScript/issues/52331
    - 目前通过配置 `"useDefineForClassFields": false` 保证行为的兼容性



### 工程治理

* 各框架主要组件统一至 `nstarter` 工程仓库中，采用 monorepo 形式管理，不再拆分各自工程维护
  - 统一并简化 CI 编排，相关调度尽可能实现复用
* 文档工程统一整合至 monorepo 中，同步维护
* 支持所有 npm 包的同步发布


### 扩展包升级

#### nstarter-config v0.3.0

* 升级基础组件依赖
    - `nconf` -> `0.12.1`
    - `chokidar` -> `3.6.0`


#### nstarter-apm v0.4.0

* 升级基础组件依赖
    - `elastic-apm-node` -> `4.7.2`


#### nstarter-entity v0.4.0

* 基础组件升级
    - `ajv` -> 8.17.1
    - `ajv-formats` -> 3.0.1
    - `reflect-metadata` -> 0.2.2


#### nstarter-grpc v0.5.0

* 组件升级
    - `@grpc/proto-loader` -> 0.7.13
    - `@grpc/grpc-js` -> 1.11.1
    - `reflect-metadata` -> 0.2.2
* 移除已被废弃的 `server.start()` 调用


#### nstarter-lock v0.3.0

* 组件升级
    - `ioredis` - 5.4.0
    - `redis-semaphore` -> 5.6.0
      > changelog: https://github.com/swarthy/redis-semaphore/releases/tag/v5.6.0


#### nstarter-metrics v0.4.0

* 组件升级
    - `prom-client` -> 15.1.3


#### nstarter-mongodb v0.6.1

* 升级 mongoose 依赖 -> 7.8.0
    - 主要影响
        - 移除 `remove()` 方法，使用标准 `deleteOne()`, `deleteMany()` 取代
        - 移除 `update()` 方法，使用 `updateOne()`, `updateMany()` 取代
        - 移除 `callback` 异步返回支持
        - `ObjectId` 要求使用 `new` 初始化
  > 其他兼容性说明 https://mongoosejs.com/docs/7.x/docs/migrating_to_7.html
  

#### nstarter-rabbitmq v0.9.0

* 组件升级
    - `amqp-connection-manager` -> 4.1.14
    - `amqplib` -> 0.10.4


#### nstarter-redis v0.3.0

* 组件升级
    - `ioredis` -> 5.4.0


### 开发工具升级

#### nstarter-cli v1.0.2

* 升级 nstarter-core -> 1.2.0
    - 运行时环境 Node.js >= 20.16.0
    - TypeScript -> 5.x
* CLI 基础依赖升级

**Breaking**
* `1.x` 版本开始，仅支持 v2 版本模板工程。


#### nstarter-circular v0.4.0

* 组件升级
    - `chalk` -> 5.3.0
    - `commander` -> 12.1.0
    - `madge` -> 8.0.0
    - `ora` -> 8.0.1


#### nstarter-eslint-config v4.0.1

* 升级上游 alloy 规则 -> 5.1.2
    - 兼容 Typescript >= 5.0, < 5.6

* 规则调整
    - 默认关闭 `@typescript-eslint/no-unused-vars`
