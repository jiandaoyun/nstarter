## 更新日志

### 2026

* 0.5.0
  * 基础框架组件升级
    - Node.js >= 24.22.3
    - npm >= 11.19.1
  * 组件依赖升级
    - redis-semaphore -> 6.0.0
    - ioredis -> ^6.1.0，使用 5.x 的项目需同步升级客户端，Redis 服务端最低支持版本提高至 6.2
  * 测试方式调整
    - 从 Japa 迁移到 Node.js 原生测试框架，本地和 CI 均可运行 `npm --workspace nstarter-lock test`，无需启动 Redis
    - 使用真实 Redis 验证锁和信号量时，运行 `npm --workspace nstarter-lock run test:integration`

### 2025

* 0.4.0
  * 组件依赖升级
    - ioredis -> 5.7.0
    - redis-semaphore -> 5.6.2
      > changelog: https://github.com/swarthy/redis-semaphore/blob/master/CHANGELOG.md

* 0.3.2:
  * 封装抛出错误类型

* 0.3.1:
  * 增加参数记录锁持有者信息

### 2024

* 0.3.0:
  * 环境依赖升级
    - 运行时环境 Node.js >= 20.16.0
    - TypeScript -> 5.x
  * 组件升级
    - ioredis - 5.4.0
    - redis-semaphore -> 5.6.0
      > changelog: https://github.com/swarthy/redis-semaphore/releases/tag/v5.6.0
  * 开发环境依赖
    - @typescript-eslint/* -> 7.17.0
  * 支持 `commonJs` + `esModule`


### 2023

* 0.2.x:
  * 升级依赖 `redis-semaphore` 到 5.5.0, 适配相关特性, 修正了从 5.3.x - 5.5.0 差异中的系列问题:
    * Added `identifier` constructor option.
    * Added `acquiredExternally` constructor option.
    * Option `externallyAcquiredIdentifier` **DEPRECATED**.
    * Option `identifierSuffix` **DEPRECATED**.
    * Fixed reacquire expired resource in refresh
  * 由于 [Issue 193](https://github.com/swarthy/redis-semaphore/issues/193), 移除了锁重入场景的相关特性.
  * 优化测试用例写法.

### 2022

* 0.1.x: 项目初始化.
