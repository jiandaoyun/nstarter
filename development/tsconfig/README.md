## 安装

```bash
npm install nstarter-tsconfig --save-dev
```

## 开发

参考 https://www.npmjs.com/package/@tsconfig/node20


## 使用

服务项目可在 `tsconfig.json` 中继承基础模板：

```javascript
{
    "extends": "nstarter-tsconfig"
}
```

| 配置 | 用途 | 默认输出 |
| --- | --- | --- |
| `nstarter-tsconfig` | Node.js 服务 | `dist/` |
| `nstarter-tsconfig/cjs` | CJS 工程 | `dist/cjs/` |
| `nstarter-tsconfig/npm` | 发布 npm 包，继承 CJS 模板 | `dist/cjs/`，声明和声明映射输出到 `dist/types/` |
| `nstarter-tsconfig/esm` | 单独编译 ESM 产物 | `dist/esm/` |

基础、CJS 和 npm 模板要求 TypeScript >= 5.9。同时发布 CJS 和 ESM 的包可分别继承 `npm` 和 `esm` 模板构建。
