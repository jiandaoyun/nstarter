# Changelog

## 0.5.0

* 基础框架组件升级
  - Node.js >= 24.22.3
  - npm >= 11.19.1
* 工具源码迁移至 TypeScript 7.0.2 严格模式，发布 ESM JavaScript
  - 库模块编译至 `dist/lib/`，直接导入 `nstarter-circular/lib/*.js` 的项目需改用 `nstarter-circular/dist/lib/*.js`
* 组件升级
  - chalk -> 6.0.1
  - commander -> 15.1.0
  - lodash -> 4.18.1
  - ora -> 10.0.0
  - Madge 8 解析被检查项目时使用 TypeScript 5.9.3
* 移除未使用的直接依赖 `escape-string-regexp`
* 修复传入多个源路径时只检查第一个路径的问题
* 修复多个依赖环共用同一模块时，绘图用的依赖列表出现嵌套数组的问题
* 修复 `--json` 没有输出、`--no-spinner` 不显示循环依赖路径的问题
* 检测失败时将错误写入标准错误流

## 0.4.0

* 运行时环境升级
  - Node.js >= 20.16.0
* 组件升级
  - chalk -> 5.3.0
  - commander -> 12.1.0
  - madge -> 8.0.0
  - ora -> 8.0.1

## 0.3.3

* 循环检测排除的目录结构适配 nstarter 框架定义
* fix: 修正目录排除规则

## 0.3.2

* fix: 修正 esm 模块版本加载问题

## 0.3.0 

* 升级基础依赖，使用 esm 模块实现

### Breaking
* 升级 Node.js 版本要求 >= 18.12.0

