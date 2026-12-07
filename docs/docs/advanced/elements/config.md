---
title: "配置管理 (Config)"
weight: 104
---
# 配置管理

nstarter 框架提供了统一的配置管理组件 `nstarter-config`，通过安装相关包可以提供标准化的配置管理能力。


## 基本功能

* 支持从 json/yaml 加载配置文件生成配置对象
* 支持配置热更新
* 支持通过 includes 配置项引用注入配置文件


## 使用说明

```typescript
import { ConfigLoader, IConfig, ConfigLoadEvents } from 'nstarter-config';

/**
 * 示例配置对象
 */
class Config implements IConfig {
    system: {
        locale: string,
        timezone: string
    };
    includes?: string[];

    public fromJSON(obj: any): void {
        Object.assign(this, obj);
    }
}

/**
 * 生成配置单例
 */
const loader = new ConfigLoader(Config, {
    files: [
        // 直接指定文件类型
        './conf.d/config.override.yaml',
        // 支持自动按照 json/yaml 格式发现目标目录下的文件执行加载
        './conf.d/config.base'
    ],
    useEnv: true,
    useHotReload: true,
    useIncludes: true, 
    extra: {
        env: 'test'
    }
});
loader.on(ConfigLoadEvents.init_failed, (err) => {
    process.exit(1);
});

loader.initialize();
const config = loader.getConfig();
```

* 用法说明：
  - 首先声明用于构造配置单例的对象定义。
    > - 要求提供 `fromJSON` 方法，并建议方法执行过程中，有预校验入参，中断注入对象属性的逻辑。
    > - 需要从 TypeScript 接口生成 JSON Schema 时，可配合 `nstarter-entity`。在应用中直接定义校验规则时，可使用 [Zod](#使用-zod-校验配置)。
  - 配合 ConfigLoader 在提供合适配置参数后，初始化并装载配置对象。

* 参数说明：
  - `files` - 默认配置文件列表
  - `useEnv` - 是否加载环境变量参数，默认 `false`
  - `useHotReload` - 是否启用配置热加载，默认 `false`
  - `useIncludes` - 是否启用配置引用注入，默认 `false`
  - `extra` - 额外静态配置项

* 事件定义
  - `ConfigLoadEvents.init_failed` - 配置初始化失败，监听器接收包含原始错误的数组，可用 `([error]) => { ... }` 读取
  - `ConfigLoadEvents.reload_failed` - 配置重载失败，监听器接收包含原始错误的数组，可用 `([error]) => { ... }` 读取
  - `ConfigLoadEvents.reload` - 配置重新初始化完成，监听器接收包含当前配置实例的数组

## 使用 Zod 校验配置

安装 `zod`（`npm install zod`），为前例中的 `Config` 定义校验规则：

```typescript
import { z } from 'zod';

const configSchema = z.object({
    system: z.object({
        locale: z.string().trim().min(1),
        timezone: z.string().trim().min(1)
    }),
    includes: z.array(z.string()).default([])
});
```

将 `fromJSON()` 中的赋值改为 `Object.assign(this, configSchema.parse(obj))`。校验通过后才更新实例，热重载遇到无效配置时会保留上一次的有效值。

## YAML 配置值

`ConfigLoader` 按 YAML 1.2 Core Schema 解析配置。例如：

```yaml
releaseDate: 2026-12-03
displayLimit: 1_000
requestLimit: 1000
```

- `releaseDate` 读取为字符串 `"2026-12-03"`。
- `displayLimit` 读取为字符串 `"1_000"`。需要数值的字段应像 `requestLimit` 一样写为 `1000`。
- `<<` 会作为普通键读取。要让某个配置对象包含全部字段，请在该对象中展开字段。
- 跨文件组合配置时，启用 `useIncludes`，通过顶层 `includes` 列出配置文件路径。文件由 `ConfigLoader` 按配置加载顺序合并。
