## 工程简介

nstarter 是一套面向 Node.js + TypeScript 工程开发，设计的工程治理脚手架，目标是简化团队协作场景下多工程维护复杂度。

通过不同的模块组件，配合工程启动模板，可以实现 Node.js 项目的快速搭建，统一工程结构组织形式，降低团队协作负担。框架中已提供的模块包括公共核心组件，外围扩展包，开发环境配置管理等一系列工具。


## 组件介绍

- 通过相关组件目录下中 `README.md` 中的内容来进一步获取组件信息。
- `nstarter` 框架工程采用 NX 配合 npm workspace 的方式，将各独立组件以 monorepo 的形式统一纳入管理。

### 框架核心组件

- [`nstarter-core`](./core) - 框架核心组件

### 扩展包

- [`nstartre-config`](./packages/config) - 配置装载管理器
- [`nstarter-cache`](./packages/plugin-cache) - 缓存管理
- [`nstarter-entity`](./packages/plugin-entity) - 数据传输结构实体化管理工具
- [`nstarter-grpc`](./packages/plugin-grpc) - GRPC 通信插件
- [`nstarter-lock`](./packages/plugin-lock) - 分布式锁插件，基于 Redis 实现
- [`nstarter-metrics`](./packages/plugin-metrics) - 监控指标采集跟踪组件，基于 prometheus 规范
- [`nstarter-mongodb`](./packages/plugin-mongodb) - mongodb 连接管理组件
- [`nstarter-otel-trace`](./packages/plugin-otel-trace) - OpenTelemetry 分布式链路跟踪插件，用于业务方法的执行跟踪与性能分析
- [`nstarter-rabbitmq`](./packages/plugin-rabbitmq) - rabbitmq 连接管理组件
- [`nstarter-redis`](./packages/plugin-redis) - redis 连接管理组件
- [`nstarter-utils`](./packages/utils) - 通用工具包


### 开发组件

- [`nstarter-cli`](./cli) - 工程启命令行工具
- [`nstarter-circular`](./tools/circular) - 循环依赖检测工具
- [`nstarter-tsconfig`](./development/tsconfig) - TypeScript 规则模板


## 工程目录结构

```text
<nstarter>
├── ci/
│   └── toolbox/                # CI 构建工具
├── cli/                        # 命令行启动器
├── core/                       # 框架核心 (nstarter-core)
├── development/                # 开发组件
│   └── tsconfig/               # TypeScript 配置模板 (nstarter-tsconfig)
├── docs/                       # 文档
│   ├── changes/                # 变更说明
│   └── docs/                   # 使用文档
├── packages/                   # 扩展组件包
│   ├── config                  # 配置装载管理 (nstarter-config)
│   ├── package-*/              # 插件包
│   └── utils/                  # 通用工具包 (nstarter-utils)
├── tools/                      # 开发工具组件
├── typings/                    # TypeScript 公共类型定义
├── package.json                # 全局 npm 工作目录配置
├── nx.json                     # nx 配置
├── README.md                   # 工程说明文件
└── LICENSE                     # 许可证文件
```


## 关键指令

- `npm install`: 依赖安装
- `npm run build`: 编译构建
- `npm run test`: 单元测试
- `npm run eslint`: 代码质量检测


## 开发规范

- 每行只写一条语句。分支中的赋值、调用和返回各自独占一行。回调需要判断条件并计算结果时，使用分行的函数体。
- 多步链式调用按步骤换行。函数实参需要条件判断或多步计算时，先用具名变量保存结果，再传给函数。
- 非空 JSON 对象和对象字面量的属性单独成行，包括单属性、简写属性和展开项。枚举多个属性名、选项或环境变量名时，每项单独一行。具有稳定业务含义的枚举优先使用具名常量维护。CLI 命令名、别名和命令专属选项值直接写在对应的命令定义处，保留上下文。每个 CLI 命令注册前使用一行简短中文注释说明职责。
- 新增或修改的方法和具名函数使用多行中文 JSDoc。首行写 `/**`，末行写 `*/`，正文说明用途。为每个参数编写 `@param 参数名 - 说明`，涉及可选值、默认值或空集合时说明含义。按需补充 `@returns` 和 `@throws`。中文注释行末省略句号。
- 长函数在关键步骤前用简短中文注释说明该阶段的目的，以及必要的执行顺序或判断依据。

使用文档用无序列表说明单项参数或返回字段。需要横向比较用途、默认值或不同模式行为时，优先使用表格。需要突出关键行为时，使用 Markdown 的 `[!NOTE]` 提示块，并用无序列表拆分要点。历史迁移信息记录在 Changelog 中。

### CLI 输出

新增或修改 CLI 命令时，结果输出、日志分级、交互提示和错误处理遵循 [CLI 设计中的控制台输出约定](./cli/docs/01-cli-design.md#控制台输出)。

### Git 提交信息

编写 Git 提交信息时，遵循 [Conventional Commits 1.0.0（约定式提交）](https://www.conventionalcommits.org/zh-hans/v1.0.0/)。

```text
<type>[可选 scope][!]: [任务号 ]<description>

[可选正文]

[可选脚注]
```

- 新增功能使用 `feat`，修复缺陷使用 `fix`。其他变更可按用途选用 `docs`、`build`、`ci`、`refactor`、`perf`、`test`、`style` 或 `chore` 等类型。
- `scope` 可省略。填写时用圆括号包住范围，优先使用受影响的组件名，如 `(core)` 或 `(plugin-http-request)`。
- 标题使用英文冒号和一个空格分隔前缀与简短描述。有关联任务时，在描述前写任务号并以空格分隔。同一任务拆分的每笔提交都沿用该任务号。需要补充原因或影响时，可添加正文。各部分之间留一个空行。
- 破坏性变更必须在标题的冒号前加 `!`，或在脚注使用 `BREAKING CHANGE: <说明>`。仅使用 `!` 时，标题应说明不兼容的变化。

```text
fix(plugin-http-request): 保留请求超时的底层错误
docs: g-7181922983 补充 Git 提交信息规范
```

```text
build!: 将最低 Node.js 版本提高到 24

BREAKING CHANGE: 使用 Node.js 22 的项目需要先升级到 Node.js 24。
```

### PR 模板维护

PR 标题沿用提交标题的类型和任务号格式。分阶段的框架升级使用 `feat`，在标题末尾用空格接 `(part-1)`、`(part-2)` 等阶段编号。

```text
feat: g-7181922983 nstarter 框架升级适配 Node.js 24 (part-1)
```

PR 正文使用 Markdown，按以下三级标题组织。验证清单只勾选已实际通过的项目。

```md
### 本期范围

说明本次交付的范围。分阶段升级时，写明本期实际验证的版本。

### 主要变更

- 按组件或工具链列出改动及其对使用方的影响。

### 验证情况

- [x] 已通过的检查及结果
- [ ] 待验证项
```

### Changelog 编写

沿用各组件历史 CHANGELOG 的格式，用中文短句记录用户可感知的变化。破坏性变更简述影响和必要的迁移动作。

提高 Node.js、npm 等基础环境的最低版本时，在“基础框架组件升级”下列出版本要求即可。

相对导入和再导出补全 `.js` 后缀的说明，仅记录在 Core 和框架总变更记录（`docs/changes/changelog.md`）中。

### 单元测试维护

- 测试辅助函数和文件按具体职责命名，例如 `createCliEnvironment` 表示创建独立的 CLI 测试环境。

- 新增或改写的用例标题使用英文 `<domain>: <behavior>`，例如 `deploy: use default modules`。领域标识说明验证范围，行为简述预期结果。测试编译产物统一输出到包内 `dist/.build/test/`。
- 单元测试优先采用简单、快速的验证方式。外部服务在调用边界模拟，每个用例只执行覆盖目标行为所需的步骤。
- 单元测试避免固定等待，禁止使用超过 1000 毫秒的固定等待。验证重试、退避、过期或超时使用模拟定时器，等待 I/O 进度使用明确的事件。仅验证重试次数时将间隔设为零，避免多个用例累积延迟。
- 新增或迁移单元测试时，使用 `node:test` 和 `node:assert/strict`，文件沿用 `*.test.ts`。用例默认超时 5 秒。
- 发布 ESM 的包优先通过包名导入，覆盖使用方实际加载的入口。保留 CommonJS 入口的包，在打包后验证 `require('<包名>')`。
- ESM 测试在 `test/package.json` 中声明 `"type": "module"`，并将该文件随测试编译到输出目录。`test/tsconfig.json` 供 IDE 和测试命令共用，启用 Node 类型，`include` 每项单独一行。可参考 [Utils 测试配置](./packages/utils/test/tsconfig.json)。
- 覆盖率共用根目录的 `c8` 依赖和 [覆盖率配置](./.c8rc.json)。每个包在自己的 `coverage/` 下生成 LCOV 和 HTML 报告，LCOV 路径应指向 TypeScript 源文件。
- 从干净工作区或修改源码后，运行 `npx nx test <包名>`，由 Nx 先构建依赖包和本包。构建产物已是最新时，可用 `npm test --workspace <包名>` 直接编译并运行用例。包内测试脚本不得清理发布产物。
- 原生测试直接调用 `node --test`，V8 错误堆栈上限为 100 帧。每个用例只执行一次，有失败时返回非零退出码。迁移时核对用例数、跳过项和失败退出码。

### 子目录规范

维护 `docs/` 下的内容时，遵循 @docs/AGENTS.md 中的维护规范。
