---
title: "工程启动器 (CLI)"
sidebar_position: 1
---

`nstarter` 可以从模板创建 Node.js 工程，也可以为已有工程预览依赖升级、追加模块文件。

CLI 采用**人类用户优先（Human First）**的设计，同时支持**面向 agent 的自动化调用**。开发者在终端运行 `nstarter deploy` 即可进入向导，已通过参数指定的选择会直接采用，默认结果以简短文本呈现。编码 agent 可以先运行 `nstarter guide` 读取离线指南，再通过同一部署命令显式传参，用 `--non-interactive` 执行并用 `--format json` 读取结果。

> 本工具当前适用于私有项目内部测试。

## 安装与帮助

- Node.js ≥ 24.22.3，npm ≥ 11.19.1。
- 安装 Git。部署会创建首次提交，请先配置 Git 提交身份。首次克隆公共模板需要网络，私有仓库还需要可用的 Git 凭据。

```bash
npm install -g nstarter
nstarter --version
```

运行 `nstarter --help` 查看命令列表，进入具体命令后用 `--help` 查看参数，例如 `nstarter add module --help`。离线指南默认使用英文，简体中文可通过 `nstarter guide --lang zh-cn` 读取。

## 与编码 agent 配合使用

让 agent 在能访问目标工程的终端运行 `nstarter guide`。它会读到与已安装 CLI 版本配套的命令说明。交代任务时，给出目标工程、要使用的模板，以及本次期望的结果，例如创建工程、仅评估变更，或应用变更并运行测试。

下面这段任务说明可以直接交给 agent：

> 请先运行 `nstarter guide`，列出缓存模板及可选模块，让我选择适用于 `./demo` 的模板和要追加的模块。确定选择后，用 `add module` 做非交互预览并读取 JSON 报告。列出 CLI 可以创建的文件和遇到的冲突；对照模板和当前工程，指出还要调整哪些注册代码、配置或依赖。本次只做评估。

模块追加预览时，agent 可用 `files` 和 `conflicts` 说明哪些文件可以创建、哪些路径受阻，再按 `review` 的位置读取模板和工程内容。评估依赖升级时，同样可以先用 `upgrade` 的 `--dry-run` 和 `--format json` 获取逐包差异，让 agent 据此查找受影响的调用点并列出需要验证的测试。[模块追加](#已有工程的模块追加) · [依赖升级](#已有工程的依赖升级)

## 模板准备与模块查询

首次使用先准备默认仓库缓存，再列出可用模板。下文的 `<template>` 请替换为列表中的模板名，`<module>` 请替换为该模板详情中的模块名。[公共模板仓库](https://github.com/jiandaoyun/nstarter-templates)

```bash
nstarter update default

nstarter get templates \
    --repo default

nstarter get template "<template>"
```

列表查询默认涵盖所有已配置仓库，详情查询默认使用 `default`。列表为空时，确认仓库标签并查看 `update` 的诊断信息。团队仓库的配置方式见[仓库管理](#仓库管理)。

要自选模块，可在部署前校验完整组合。每个选中的模块和它依赖的模块各传一次 `--module`。

```bash
nstarter get template "<template>" \
    --module "<module>" \
    --format json
```

成功时可在 `selectedModules` 查看通过校验的选择。若收到 `MISSING_MODULES`，按 `error.missingModules` 补齐所列依赖，再用同一组模块名部署。

## 新工程部署

在终端运行 `nstarter deploy` 进入向导。可预先传入已确定的选项，向导只补问缺项。目标目录须为空或尚未创建。以下命令用所选模板的默认模块创建 `demo` 工程，并跳过依赖安装。

```bash
nstarter deploy \
    ./demo \
    --name demo \
    --template "<template>" \
    --non-interactive \
    --no-install
```

| 输入 | 终端向导 | 非交互部署 |
| --- | --- | --- |
| 目标目录、`--name`、`--template` | 询问缺项，目标目录提供建议值。 | 三项均须显式传入。 |
| `--repo` | 已指定模板时使用默认仓库，也可显式指定其他来源。 | 默认为 `default`。 |
| `--module`、`--no-modules` | 模块名可重复传入。省略时向导按模板默认值预选。 | 省略时采用模板默认组合。显式模块名表示完整选择，`--no-modules` 表示空集合。 |
| `--install`、`--no-install` | 省略时询问是否安装。 | 必须选择一项。 |

> [!NOTE]
>
> - 部署先生成工程并创建 Git 首次提交，再按选择安装 npm 依赖。
> - Git 初始化失败时，生成的文件已在目标目录；安装失败时，首次提交已经创建，可以在目标目录直接重试 `npm install`。

## 已有工程的模块追加

从模板详情中选取工程尚需接入的模块，先预览追加计划。`add module` 后直接列出一个或多个模块名，`--target` 指向已有工程，默认取当前目录。可交互时省略名称会打开模块选择；自动化调用需显式提供模板和至少一个模块名。

```bash
nstarter add module "<module>" \
    --target ./demo \
    --template "<template>" \
    --non-interactive \
    --dry-run \
    --format json
```

- 查看 `files` 确认候选文件。目标须有有效的 `package.json`，所有候选文件的父目录须已存在。遇到 `conflicts` 时按路径核对原因，已存在且内容相同的文件也会拦截。确认目录布局适合本工程后重新预览。
- 从 `template.directory` 定位模板，对照 `review` 中的文件、区段行号或配置键评估共享内容。依赖模块、包声明、脚本和注册代码由调用者结合当前工程接入。
- 核对通过后移除 `--dry-run`，保留其他参数执行。预检冲突时整批零写入；写入中途失败时，根据各文件状态区分已创建和待处理项。

## 已有工程的依赖升级

先选定要对齐的本地模板。需要比较上游最新内容时先更新仓库缓存，再预览依赖差异。下例中的两条命令分别用于预览和确认后的执行。

```bash
nstarter upgrade \
    ./demo \
    --template "<template>" \
    --dry-run

nstarter upgrade \
    ./demo \
    --template "<template>" \
    --format json \
    --output ./upgrade-report.json
```

| 选项 | 行为 |
| --- | --- |
| `--repo`、`--template` | 显式选项分别覆盖工程已有模板记录。仓库默认为 `default`，工程缺少模板记录时须指定模板名。 |
| `--strict` | 对双方共有的包采用模板的完整版本声明。默认尽量保留工程的版本约束形式，无法可靠对齐时报告跳过原因。 |
| `--dry-run` | 预览本次差异。也可与报告文件选项组合，在修改工程前保存完整报告。 |
| `--format json` | 终端默认给出简短文本摘要，最多列三项变更。选择 JSON 后可读取完整报告。 |
| `--output <path>` | 将完整文本或 JSON 报告写入指定文件。相对路径以调用目录为准，父目录须存在。JSON 模式下 stdout 返回含保存路径和变更数的回执。 |

报告分别比较运行、开发和对等依赖。对 `updated` 的包检查变更记录与工程调用点，对 `skipped` 的包查看原因。工程独有包保留，模板独有包列为参考。根据报告的模板来源和可核对的提交号查阅上游变化，再更新锁文件、安装依赖并运行构建与测试。

## 自动化输出与退出码

`get`、`deploy`、`upgrade` 和 `add module` 支持 `--format json`。从标准输出读取一个 JSON 对象，进度、交互提示和诊断写入标准错误。支持向导的命令在自动化环境中使用 `--non-interactive`。

| 退出码 | 调用方处理 |
| --- | --- |
| `0` | 命令正常完成。部署查看是否取消；升级和追加区分预览及实际执行。 |
| `2` | 输入或前置条件有误。读取 `error.code`、`error.message` 及缺少的模块或冲突位置，修正后重试。 |
| `1` | 执行失败。先检查当前工程及报告中的阶段或已完成项。升级报告保存失败时，`error.applied` 表示已经写回的变更数。 |

## 仓库管理

| 命令 | 用途 |
| --- | --- |
| `config set repo.<tag> <url>` | 在用户目录的 `.nstarter/config.json` 中保存仓库标签和 Git 地址。 |
| `update [repo]` | 克隆或更新指定仓库的本地缓存，省略标签时使用 `default`。 |
| `clean [repo]` | 清理缓存，保留来源配置。省略标签时清理所有仓库缓存。 |
| `remove <repo>` | 移除指定自定义仓库的配置并清理其缓存。 |

配置团队仓库后，先执行 `nstarter update team` 准备缓存，再在查询、部署或维护命令中传入 `--repo team`。自定义模板的目录、模块声明和条件代码块见[模板开发文档](../extension/develop/templating.md)。
