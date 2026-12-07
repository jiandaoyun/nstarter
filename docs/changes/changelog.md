---
title: "变更记录"
---

import Admonition from '@theme/Admonition';

## 2026-12 变更记录

- ![nstarter-core](https://img.shields.io/badge/nstarter--core-v1%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter](https://img.shields.io/badge/nstarter-v2%2E0%2E0-orange?logo=npm&style=flat)
- ![nstarter-tsconfig](https://img.shields.io/badge/nstarter--tsconfig-v0%2E6%2E0-orange?logo=npm&style=flat)
- ![nstarter-circular](https://img.shields.io/badge/nstarter--circular-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-mongodb](https://img.shields.io/badge/nstarter--mongodb-v0%2E8%2E0-orange?logo=npm&style=flat)
- ![nstarter-grpc](https://img.shields.io/badge/nstarter--grpc-v0%2E7%2E0-orange?logo=npm&style=flat)
- ![nstarter-rabbitmq](https://img.shields.io/badge/nstarter--rabbitmq-v0%2E11%2E0-orange?logo=npm&style=flat)
- ![nstarter-redis](https://img.shields.io/badge/nstarter--redis-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-lock](https://img.shields.io/badge/nstarter--lock-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-http-request](https://img.shields.io/badge/nstarter--http--request-v0%2E2%2E0-orange?logo=npm&style=flat)
- ![nstarter-config](https://img.shields.io/badge/nstarter--config-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-cache](https://img.shields.io/badge/nstarter--cache-v0%2E4%2E0-orange?logo=npm&style=flat)
- ![nstarter-entity](https://img.shields.io/badge/nstarter--entity-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-metrics](https://img.shields.io/badge/nstarter--metrics-v0%2E5%2E0-orange?logo=npm&style=flat)
- ![nstarter-otel-trace](https://img.shields.io/badge/nstarter--otel--trace-v0%2E2%2E0-orange?logo=npm&style=flat)
- ![nstarter-utils](https://img.shields.io/badge/nstarter--utils-v0%2E5%2E0-orange?logo=npm&style=flat)

### 核心变更

* 基础框架组件升级
    - Node.js >= 24.22.3
    - npm >= 11.19.1
* 构建工具升级
    - TypeScript -> 7.0.2
    - Nx -> 24.1.0
    - ESLint 升级到 10，使用 `eslint-config-nstarter` 5.0 的 flat config，移除 4.1.0 的 TypeScript 依赖覆盖
* 单元测试与覆盖率
    - 测试框架由 Mocha、Japa 统一迁移至 Node.js 内置的 `node:test`，断言由 Chai 迁移至 `node:assert/strict`
    - 覆盖率工具由 nyc 统一为 `c8`，按包生成 LCOV 和 HTML 报告，覆盖率位置映射到 TypeScript 源文件

:::info

- Node.js 原生 ESM 要求相对模块路径写明文件扩展名。源码中的相对导入和再导出补全 `.js` 后，编译产物可直接按文件名解析，为后续迁移原生 ESM 做准备。
- Core 及依赖它的扩展包继续让 `import` 和 `require` 共用 CommonJS 入口，使两种加载方式在同一进程中共享依赖注入容器和服务实例。

:::

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 运行与构建环境
    - 升级前需将开发、CI 和部署环境对齐到上述 Node.js 和 npm 最低版本
* 扩展包兼容范围
    - 升级 MongoDB、gRPC、RabbitMQ、HTTP Request、Cache 或 OTel Trace 时，需同步安装 `nstarter-core >=1.4.0 <2.0.0`

</Admonition>

#### nstarter-core v1.4.0

* 组件更新
    - `inversify` -> 8.3.0
    - `winston` -> 3.19.0
* 实现调整
    - `requestId` 和 `traceId` 改用 Node.js 内置的 `crypto.randomUUID()` 生成

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 直接调用 Inversify 7 容器 API 的项目，需按 v8 接口调整自定义容器代码。[Inversify 8 迁移说明](https://inversify.io/zh/docs/guides/migrating-from-v7/)

</Admonition>

### 开发工具升级

#### nstarter v2.0.0（CLI）

* 组件更新
    - `nstarter-core` -> 1.4.0
    - `glob` -> 15.0.0
    - `inquirer` -> 14.3.1
    - `js-yaml` -> 5.5.0
    - `simple-git` -> 4.1.0
* 新特性
    - 工程部署
        - `deploy` 支持预填工程参数、选装模块和安装策略，交互向导仅补问缺项
    - 模板查询与模块追加
        - `get template <name>` 支持查询默认模块、模块依赖，并校验选装组合
        - `add module --dry-run` 可预览待追加文件、路径冲突和需要手动接入的代码位置
    - 工程升级
        - `upgrade --dry-run` 可预览依赖变更，默认保留工程已有的版本前缀
        - `--strict` 按模板声明对齐版本
        - `--format json` 和 `--output <path>` 可导出完整升级报告，包含上游模板引用
    - 离线指南与输出
        - `guide` 提供中英文离线指南
        - 部署与模板查询支持 JSON 输出
* 缺陷修复
    - 修复交互式部署覆盖工程名称和目标目录的问题

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 模板查询命令
    - 使用 `list` 或 `ls` 列出缓存模板的脚本，改用 `get templates`
* 非交互部署
    - 自动化脚本将 `-y` 或 `--yes` 替换为 `--non-interactive`
    - 显式传入 `--install` 或 `--no-install` 指定安装策略

</Admonition>

#### nstarter-tsconfig v0.6.0

* 组件更新
    - 基础和 CJS 模板改用 `module: node20`
* 新特性
    - 新增 `nstarter-tsconfig/npm`，用于生成 CJS 产物、类型声明和声明映射

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 模板兼容性
    - 基础、CJS 和 npm 模板要求 TypeScript >= 5.9
    - 原先继承 CJS 模板并发布 `dist/types` 的包，改为继承 `nstarter-tsconfig/npm`

</Admonition>

#### nstarter-circular v0.5.0

* 组件更新
    - 工具以 ESM JavaScript 发布
    - `chalk` -> 6.0.1
    - `commander` -> 15.1.0
    - `lodash` -> 4.18.1
    - `ora` -> 10.0.0
    - Madge 8 使用 TypeScript 5.9.3 解析被检查的项目
* 缺陷修复
    - 传入多个源路径时，逐一检查所有路径
    - 修复多个依赖环共用模块时的绘图异常
    - `--json` 可正常输出检测结果
    - `--no-spinner` 可正常显示循环依赖路径
    - 检测错误写入标准错误流

### 扩展包升级

#### nstarter-mongodb v0.8.0

* 组件更新
    - `mongoose` -> 9.13.1
    - MongoDB Node.js 驱动 -> 7.9.1
    - 移除旧版 Mongoose 回调使用的 `@mongoosejs/async-hooks` 补丁
* 新特性
    - 新增首次连接宽限期 `startupGraceMs`，启动网络故障持续至期限时记录一次错误日志
    - 支持监听启动重试、恢复和运行期断连事件
* 服务端兼容性验证
    - MongoDB 8.3 已验证聚合表达式 `$map` 的 `arrayIndexAs` 参数
    - MongoDB 9.0 已验证时序集合重命名
* 弃用选项
    - `findOneAndUpdate()` 和 `findOneAndReplace()` 的 `new`、`returnOriginal` 已弃用，改用 `returnDocument: 'before' | 'after'`

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 服务端版本
    - 驱动要求 MongoDB >= 4.4，使用 4.2 的项目需先升级服务端
* Mongoose 9 接口
    - `updateOne()`、`updateMany()` 和 `findOneAndUpdate()` 使用数组更新管道时，需显式启用 `updatePipeline: true`
    - 索引定义需移除 `Schema.index()` 的 `background` 选项
    - [Mongoose 9 迁移说明](https://mongoosejs.com/docs/migrating_to_9.html)

</Admonition>

#### nstarter-grpc v0.7.0

* 组件更新
    - `@grpc/grpc-js` -> 1.14.7
    - `@grpc/proto-loader` -> 0.8.1

#### nstarter-rabbitmq v0.11.0

* 组件更新
    - `amqp-connection-manager` -> 5.0.1
    - `amqplib` -> 2.4.3，采用包自带的类型声明
    - 移除消费者本地重试依赖 `async-retry`

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 心跳配置
    - `heartbeatInterval: 0` 现在会关闭心跳
    - 此前依赖服务端建议值的项目需显式配置正数秒数
* 消费者重试
    - 本地重试的 `retry` 事件现在传递上一次处理失败的异常

</Admonition>

#### nstarter-redis v0.5.0

* 组件更新
    - `ioredis` -> 6.1.0
* 新特性
    - 默认使用 RESP2，通过 `protocol: 3` 启用 RESP3
    - 经代理连接时，启用 RESP3 需要代理支持 `HELLO 3`
    - RESP3 沿用兼容返回类型，例如 `ZSCORE` 仍返回字符串
* 缺陷修复
    - 修复集群模式下 `lazyConnect` 配置未生效的问题

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* Redis 服务端最低版本由 2.6.12 提高至 6.2。使用更早版本的项目需先升级服务端，RESP2 和 RESP3 均适用

</Admonition>

#### nstarter-lock v0.5.0

* 组件更新
    - `redis-semaphore` -> 6.0.0
* 测试覆盖
    - 真实 Redis 集成测试覆盖互斥锁竞争、续期、释放和信号量并发限制

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 客户端依赖范围调整为 `ioredis ^6.1.0`，使用 5.x 的项目需同步升级客户端
* Redis 服务端最低支持版本提高至 6.2

</Admonition>

#### nstarter-http-request v0.2.0

* 组件更新
    - `axios` -> 1.21.1
    - `undici` -> 8.14.0
    - `https-proxy-agent` -> 9.1.0（HTTPS 正向代理）
    - `lru-cache` -> 11.5.4（DNS 缓存）
    - `escape-string-regexp` -> 5.0.0（域名匹配）
* 行为变更
    - Undici 等待建立连接期间，整次请求超时会立即取消请求

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* Undici 超时错误判断
    - 原先检查 `cause.code` 的调用方需改查外层 `error.code`
        - 整次请求先超时，错误码为 `ECONNABORTED`
        - 连接器先超时，错误码为 `UND_ERR_CONNECT_TIMEOUT`

</Admonition>

#### nstarter-config v0.5.0

* 组件更新
    - `chokidar` -> 6.0.0
    - `js-yaml` -> 5.5.0
* 缺陷修复
    - `ConfigLoader` 移除对工程全局 `Constructor` 的依赖

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* YAML 配置迁移到 1.2 Core Schema
    - 未加引号的日期按字符串读取
    - 带下划线的数字（如 `1_000`）按字符串读取
    - `<<` 按普通键读取，依赖合并键的配置需展开

</Admonition>

#### nstarter-cache v0.4.0

* 组件更新
    - 显式声明装饰器所需的 `reflect-metadata`，随组件一并安装

#### nstarter-entity v0.5.0

* 组件更新
    - `ajv` -> 8.20.0
    - `typescript-json-schema` -> 0.68.0
* 缺陷修复
    - `entityAttr` 移除对工程全局 `Constructor` 的依赖

#### nstarter-metrics v0.5.0

* 组件更新
    - `prom-client` 迁移至 `@prometheus-io/client` 0.16.1

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 带标签的指标类型
    - 显式声明带标签的指标类型时需指定标签名，如 `Counter<'route'>`
    - 使用 `labelNames` 声明标签时，可由 TypeScript 推断标签名

</Admonition>

#### nstarter-otel-trace v0.2.0

* 组件更新
    - NodeSDK 和 instrumentation -> 0.301.2
    - 跟踪组件迁移至 `@opentelemetry/sdk-trace` 3.1
* 缺陷修复
    - 修复 `@span` 装饰方法的实例绑定
    - 将延迟回调抛出的错误记录到 span

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 下游自行创建 `SimpleSpanProcessor` 时，需改用 `{ exporter }` 形式的构造参数

</Admonition>

#### nstarter-utils v0.5.0

* 模块入口调整
    - `import` 使用原生 ESM 入口
    - `require` 使用 CommonJS 入口

### CI 构建环境

* CI 镜像构建
    - Dockerfile 切换至 1.20 稳定语法，移除 `-labs`
    - 使用内置 BuildKit 时，建议 Docker Engine 29.1+
* 文档站运行镜像
    - nginx -> `1.30.8-alpine`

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

<Admonition type="warning" icon="⚠️" title="Breaking changes">

* 要求 Typescript 版本 >= 5.5

</Admonition>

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

<Admonition type="warning" icon="⚠️" title="Breaking">

* `1.x` 版本开始，仅支持 v2 版本模板工程。

</Admonition>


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
