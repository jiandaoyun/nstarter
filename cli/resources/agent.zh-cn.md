# nstarter CLI 使用指南

`nstarter guide` 默认输出英文指南，`nstarter guide --lang zh-cn` 输出简体中文指南。两份指南均可在任意目录离线读取。使用 `nstarter --version` 查看版本，`nstarter --help` 查看命令，`nstarter <命令> --help` 查看参数。相对工程路径以调用目录为准。

## 发现模板与校验模块

CLI 内置仓库标签 `default`，首次使用可直接运行 `nstarter update default` 克隆模板，已有缓存时该命令会检查更新。其默认来源为 [nstarter 公共模板仓库](https://github.com/jiandaoyun/nstarter-templates)。

1. 准备仓库缓存。首次克隆公共仓库需要 Git 和网络。
2. 列出缓存模板，从 `items` 选择仓库标签和模板名。列表为空时检查仓库标签和 `update` 的诊断信息。
3. 查询所选模板的模块与默认组合。示例中的 `<template>` 替换为 `items` 中所选的模板名，`<module>` 替换为模板详情 `modules` 中的模块名。需要自定义组合时，按模块的 `name` 传入完整选择。

```bash
nstarter update default

nstarter get templates \
    --repo default \
    --format json

nstarter get template \
    "<template>" \
    --repo default \
    --format json
```

| 查询参数 | 适用范围 | 用途 |
| --- | --- | --- |
| `--repo <tag>` | 列表、详情 | 限定仓库。省略时列表涵盖所有已配置仓库，详情使用 `default` 仓库。 |
| `--module <name>` | 详情 | 可重复传入，校验所选模块及其依赖。 |
| `--no-modules` | 详情 | 显式校验空集合，与 `--module` 互斥。 |

| JSON 字段 | 何时返回 | 含义 |
| --- | --- | --- |
| `items` | 查询列表 | 每项包含仓库标签和模板名。无匹配项时返回空数组。 |
| `modules` | 查询详情 | 各模块的名称、显示名、类别和直接依赖。 |
| `defaultModules` | 查询详情 | 模板默认选中的模块名。 |
| `selectedModules` | 显式选择通过校验 | 本次选中的模块名。 |
| `error.missingModules` | 所选组合缺少依赖 | 需要补选的全部模块名，包括间接依赖。 |

部署前可以用详情查询返回的模块名验证自选组合。每个选中模块及其依赖各传一次 `--module`。

```bash
nstarter get template "<template>" \
    --module "<module>" \
    --format json
```

使用自定义仓库时，先用 `nstarter config set repo.team <url>` 保存 Git 地址，再用 `nstarter get templates --repo team --format json` 确认标签已被识别。首次克隆前，`items` 为空数组是正常结果。运行 `nstarter update team` 后再次查询，详情和部署沿用该仓库标签。使用私有仓库时提前配置 Git 凭据。

## 部署

先配置 Git 提交身份，准备空目录或尚未创建的目标路径。自动调用时使用 `--non-interactive`，选择 `--install` 或 `--no-install`。已有缓存直接复用，缺失时从已配置仓库克隆。安装 npm 依赖可能需要网络。

```bash
nstarter deploy \
    ./demo \
    --name demo \
    --template "<template>" \
    --non-interactive \
    --no-install \
    --format json
```

| 参数 | 用途 | 交互时省略 | 非交互时省略 |
| --- | --- | --- | --- |
| `target` | 目标目录，支持相对路径 | 询问并给出建议路径 | 报错 |
| `--name <name>` | npm 项目名称 | 询问 | 报错 |
| `--repo <tag>` | 模板仓库标签 | 已指定模板时用 `default`，否则从已配置仓库中选择 | 使用 `default` |
| `--template <name>` | 仓库内的模板名 | 列出可选模板 | 报错 |
| `--module <name>` / `--no-modules` | 重复传入模块名表示完整选择，后者表示空集合 | 有选装项时显示复选框，按模板默认值预选 | 采用模板默认集合 |
| `--install` / `--no-install` | 生成工程后安装或跳过 npm 依赖，两者互斥 | 询问 | 报错，须选择一项 |

使用 `--non-interactive` 时按最后一列处理缺项。

部署结果包含以下字段。

- `status` 为 `deployed` 表示已创建工程，为 `cancelled` 表示用户取消。
- `git` 为 `committed` 表示已创建首次提交。
- `install` 为 `installed` 或 `skipped`，分别表示已安装依赖或跳过安装。

> [!NOTE]
>
> - `get`、`deploy`、`upgrade` 和 `add module` 使用 `--format json` 时，从 stdout 读取单个 JSON 对象，诊断日志写入 stderr。
> - 退出码 `0` 表示命令正常完成。部署时可读取 `status` 区分已部署和用户取消。
> - 退出码 `2` 表示输入或执行条件有误。根据 `error.code` 和 `error.message` 修正后重试。
> - 退出码 `1` 表示执行失败。若 `error.stage` 为 `git`，工程文件已生成，可在目标目录修复 Git 问题并提交。
> - 若 `error.stage` 为 `install`，工程已有首次提交，直接在目标目录重试 `npm install`。

上述部署成功后，结果中有 `status: "deployed"` 和 `install: "skipped"`。如果收到 `error.code: "UNKNOWN_TEMPLATE"`，重新列出该仓库的模板，再用返回的模板名重试。

## 向已有工程追加模块

先用 `get template <name>` 查询缓存模板。在 `add module` 后依次列出模块名，用 `--target` 指定已有工程，默认取当前目录。为已有工程 `./demo` 选择适用的模板和仍需接入的模块。核对后移除 `--dry-run` 执行。

```bash
nstarter add module "<module>" \
    --target ./demo \
    --template "<template>" \
    --non-interactive \
    --dry-run \
    --format json
```

| JSON 字段 | 评估方式 |
| --- | --- |
| `template`、`target` | 从本地模板目录 `template.directory` 和目标根目录解析条目路径。跨环境使用模板来源、路径及提交号；缓存含本地修改时还需对应快照。 |
| `files`、`conflicts` | 检查计划或已创建的独立文件。发生冲突时按路径和原因处理，已存在且内容相同的文件也会拦截。 |
| `review` | 从 `path`、模块标记及行号范围核对共享代码和替代分支。`key` 按层给出清单或配置键，短标量附模板值和目标现值。大对象、多行脚本按位置读取。 |

> [!NOTE]
>
> - 目标须有有效的 `package.json` 及本次文件所需的父目录。预检退出码 2 表示工程零写入。执行期间出现 I/O 错误时退出码为 1，按各文件的 `status` 核对已完成项。
> - 组件依赖按当前模板列入报告。评估后续代码注册、配置及安装依赖的工作时，请核对当前工程中的实际实现。

## 升级依赖声明

使用本地缓存模板。工程没有模板记录时传入 `--template`。显式参数逐项覆盖 `.nstarter/project.json` 中的记录。仓库默认取 `default`，目标默认取调用目录。

```bash
nstarter upgrade \
    ./demo \
    --template "<template>" \
    --dry-run \
    --format json

nstarter upgrade \
    ./demo \
    --template "<template>" \
    --format json \
    --output ./upgrade-report.json
```

| 结果 | 读取方式 |
| --- | --- |
| 文本 stdout | 默认摘要最多显示三项包变更。传入 `--output` 保存完整文本报告。 |
| JSON stdout | 读取版本号为 1 的单个报告。指定 `--output` 后，从回执读取 `status`、变更数 `updated` 和完整报告路径 `output`。报告父目录须已存在。 |
| `dependencies` | 按分组及包名核对 `before`、`templateSpec`、`after`。对 `updated` 项做兼容性检查，对 `skipped` 项查看原因。工程独有包保留，模板独有包仅供参考。 |
| `template` | 用 `source`、`path` 和 `revision` 定位上游。提交号不可用时，根据 `warning` 核对本地缓存。 |

> [!NOTE]
>
> - 默认对普通版本保留工程中的精确、脱字符或波浪号写法；模板的比较范围整体沿用，无法可靠对齐的声明列为跳过。使用 `--strict` 可对共有包采用模板的完整声明。
> - 退出码 `0` 包含 `planned`、`applied`、`unchanged`。预览保留工程清单，无变化时也保留清单修改时间。
> - 升级失败时读取 `error.code` 和 `error.message`。若为 `REPORT_WRITE_FAILED`，`error.applied` 表示已应用的数量，`error.path` 表示保存失败的位置。

升级后检查目标工程的 `package.json` 差异，结合包的变更记录、项目调用点以及模板的 `.ns_template/CHANGELOG.md`（若存在）核对兼容性，再更新 lockfile 并运行构建和测试。

## 仓库维护

| 命令 | 作用 |
| --- | --- |
| `config set repo.<tag> <url>` | 保存仓库地址到用户目录的 `.nstarter/config.json`。 |
| `update [repo]` | 通过 Git 克隆或更新 `~/.nstarter/repos/` 下的仓库缓存。 |
| `clean [repo]` | 清理本地缓存，省略标签时清理全部仓库缓存。 |
| `remove <repo>` | 删除指定标签的仓库配置并清理相应缓存。 |
