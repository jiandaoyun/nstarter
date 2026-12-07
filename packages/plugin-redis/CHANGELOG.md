# Changelog

## 0.5.0

* 组件依赖升级
  - ioredis -> 6.1.0
* 默认使用 RESP2，支持通过 `protocol: 3` 启用 RESP3
  - 经代理启用 RESP3 时，代理需支持 `HELLO 3`
  - 启用 RESP3 后沿用兼容返回类型，例如 `ZSCORE` 仍返回字符串
* 修复集群模式下 `lazyConnect` 配置未生效的问题

### Breaking changes

* ioredis 的服务端支持下限由 Redis 2.6.12 提高至 6.2，使用更早版本的项目需先升级服务端，RESP2 和 RESP3 均适用

## 0.4.0

* 升级 ioredis -> 5.7.0
  - 兼容 redis 版本 2.6.12 ~ latest


## 0.3.1

* 支持连接哨兵模式redis

## 0.3.0

* 组件升级
  - ioredis -> 5.4.0
* 支持 `commonJs` + `esModule`


## 0.2.0

* 移除 Connector 对外层服务的 name 管理行为
* 使用原生 EventEmitter 抛出连接事件
  * 新增事件监听类型申明
* 新增 lazyConnect 模式，支持手动调度异步初始化

### 组件升级
* 升级 nstarter 框架，适配 nstarter-core 1.0
* 升级 ioredis 依赖 -> 5.3.1x
  * 支持 redis 6+ 鉴权协议 
  * https://github.com/luin/ioredis/wiki/Upgrading-from-v4-to-v5

### Breaking
* Connector 连接实例的泛型定义转由 `getClient` 方法控制
* 移除事件中的附加消息抛出
* 升级 Node.js 版本要求 >= 18.12.0
* 升级 typescript -> 4.9.5


## 0.0.3

* 去掉nstarter-core和lodash依赖

## 0.0.2

* 重载duplicate方法

## 0.0.1

* 初始化项目
