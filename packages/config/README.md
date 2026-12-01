# nstarter-config

nstarter 配置装载管理器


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
  - 配合 ConfigLoader 在提供合适配置参数后，初始化并装载配置对象。

> [!NOTE]
> **配置校验选型参考**
>
> - **nstarter-entity** 适合复用多个组件导出的 TypeScript 接口、从这些声明生成 JSON Schema，或需要嵌套配置保留类方法和 getter 的项目。
> - **Zod** 适合由模块自行定义校验规则的配置。例如端口范围、字段间约束和输入转换都可以集中写在 schema 中，再从 schema 推导 TypeScript 类型。

* 参数说明：
  - `files` - 默认配置文件列表
  - `useEnv` - 是否加载环境变量参数，默认 `false`
  - `useHotReload` - 是否启用配置热加载，默认 `false`
  - `useIncludes` - 是否启用配置引用注入，默认 `false`
  - `extra` - 额外静态配置项

* 事件定义
  - `ConfigLoadEvents.init_failed` - 配置初始化失败，参数 `err: Error`
  - `ConfigLoadEvents.reload_failed` - 配置重载失败，参数 `err: Error`
  - `ConfigLoadEvents.reload` - 配置重新初始化完成，参数 `config`

### 使用 Zod 校验配置

在使用方安装 `zod`（`npm install zod`），将下面的配置类传给 `ConfigLoader` 即可。初始化和热重载都会调用 `fromJSON()`，先校验再写回实例，校验失败时保留原值。

```typescript
import type { IConfig } from 'nstarter-config';
import { z } from 'zod';

const schema = z.object({
    port: z.coerce.number().int().min(1).max(65535),
    includes: z.array(z.string()).optional()
});

class Config implements IConfig {
    port!: number;
    includes?: string[];

    fromJSON(input: unknown): void {
        const config = schema.parse(input);
        this.port = config.port;
        this.includes = config.includes;
    }
}
```

启用 `useIncludes` 时，基础配置需先通过校验。加载器再根据实例上的 `includes` 读取引用文件，合并后重新校验。
