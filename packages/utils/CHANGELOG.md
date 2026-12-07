# Changelog

## 0.5.0
* `import` 使用原生 ESM 入口，保留 CommonJS 入口
* 单元测试迁移到 `node:test` 和 `node:assert/strict`

## 0.4.1
* 添加 `isMobileUA` 工具方法

## 0.4.0
* 升级 nstarter-core -> 1.2.0
    - 运行时环境 Node.js >= 20.16.0
    - TypeScript -> 5.x
* 支持 `commonJs` + `esModule`


## 0.3.3
* `arrayMap` 方法入参出参使用泛型

## 0.3.2
* 添加`set`、`defaults`、`isString`、`isObject`、`arrayFilter`、`arrayIncludes`、`arrayMap`、`isPlainObject`、`isNumber`、`isObjectLike`工具方法支持

## 0.3.1
* 添加调整原有 `import` 单个工具方法的方式，现在可以直接 `import NsUtils, { words } from 'nstarter-utils'` 的方式引入。

## 0.3.0
* 添加 `words`、`snakeCase`、`last`、`head`、`shift`、`arrayEach`、`isNil`、`isSafeInteger` 工具方法支持

## 0.2.0

* 基础依赖升级
