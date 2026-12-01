# Changelog

## v0.5.0

* 升级基础组件依赖
  - `chokidar` -> `6.0.0`
  - `js-yaml` -> `5.5.0`
* 移除 `lodash`、`@types/lodash` 和 `@types/js-yaml`
* 修正 `ConfigLoader` 类型声明对工程全局 `Constructor` 的依赖

### Breaking changes

* YAML 配置改用 1.2 Core Schema
  - 未加引号的日期按字符串读取
  - 带下划线的数字（如 `1_000`）按字符串读取
  - `<<` 按普通键读取，原有合并配置需展开

## v0.4.0

* 升级基础组件依赖
  - `nconf` -> `0.12.1`
  - `chokidar` -> `3.6.0`


## v0.3.1

* fix: 修正 `nconf.reset()` 在特定存储类型上存在异步行为，且无法真正移除存储的问题。  


## v0.3.0

* 支持 `commonJs` + `esModule`
* 升级运行时依赖, Node.js >= 20.16.0
* 升级基础组件依赖
  - `nconf` -> `0.12.1`
  - `chokidar` -> `3.6.0`

## v0.2.0

* 升级运行依赖

### Breaking changes
* 升级 Node.js 版本要求 >= 18.12.0 

## v0.1.0

* 初始版本，实现配置加载的统一管理
