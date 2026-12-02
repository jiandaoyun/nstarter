# nstarter CLI

`nstarter` 从缓存模板创建 Node.js 工程，也支持向已有工程追加模块和对齐依赖版本。CLI 默认面向终端中的开发者：运行 `nstarter deploy` 即可进入向导，已通过参数指定的选择会直接采用。

使用编码 agent 时，可以让它先运行 `nstarter guide` 读取离线指南，再按你的目标调用 CLI。例如，让它预览依赖升级，并根据 JSON 报告检查工程中受影响的调用点。[agent 协作示例](https://nstarter-docs.jdydevelop.com/docs/tools/cli/#与编码-agent-配合使用)

> 本工具当前适用于私有项目内部测试。

## 安装与首次部署

准备 Node.js ≥ 24.22.3、npm ≥ 11.19.1 和 Git。部署会创建首次提交，请先配置 Git 提交身份。

```bash
npm install -g nstarter

nstarter update default
nstarter get templates
nstarter deploy
```

`update default` 在首次使用时克隆公共模板仓库，之后可用同一命令刷新缓存。选择列表中的模板，按向导指定工程名、空目标目录、模块和安装策略。[公共模板仓库](https://github.com/jiandaoyun/nstarter-templates)

## 自动化部署

将 `<template>` 替换为 `nstarter get templates` 列出的模板名，即可在新目录创建工程。省略模块选项会采用模板默认组合；也可重复传入 `--module <name>` 指定完整选择，或用 `--no-modules` 选择空集合。非交互部署须显式选择安装或跳过依赖。

```bash
nstarter deploy \
    ./demo \
    --name demo \
    --template "<template>" \
    --non-interactive \
    --no-install \
    --format json
```

## 常用操作

| 任务 | 命令 | 结果 |
| --- | --- | --- |
| 查询模板 | `get template <name>` | 查看模块、默认组合和依赖。可用重复的 `--module` 校验候选组合。 |
| 追加模块 | `add module <名称…>` | 指定缓存模板，用 `--target` 选择已有工程。先用 `--dry-run` 查看拟创建的文件、冲突和共享内容的接入位置。 |
| 升级依赖 | `upgrade [target]` | 用 `--dry-run` 预览。默认输出简短摘要，`--output <path>` 保存完整报告。工程没有模板记录时传入 `--template`。 |
| 获取帮助 | `guide` | 离线读取英文指南，`--lang zh-cn` 返回简体中文。`--help` 可查看各命令参数。 |

> [!NOTE]
>
> - 表中命令均以 `nstarter` 调用。对已有工程确认预览后，移除 `--dry-run` 才会执行写入。
> - 追加时，目标文件已存在或父目录缺失会拦截整批写入。升级后，按报告核对包的兼容性，再更新锁文件并运行测试。

详细操作、参数对照和失败恢复见[工程启动器使用文档](https://nstarter-docs.jdydevelop.com/docs/tools/cli/)。自定义模板的结构与声明规则见[模板开发文档](https://nstarter-docs.jdydevelop.com/docs/extension/develop/templating/)。

## 许可

[MIT](https://opensource.org/license/mit)
