# nstarter - Node.js 模板项目启动工具

`nstarter` 是一个用来基于工程模板初始化 Node.js 项目的命令行工具。允许将各种预定义的 `包依赖`, `代码块`, `工具方法`, `业务模块` 等封装在项目模板中，来统一不同项目的开发规范。

> ⚠ 本工具当前仅适用于私有项目内部测试使用.

## 环境要求

* Node.js >= 24.22.3
* npm >= 11.19.1（Node.js 24.22.3 内置）
* git


## 安装

通过 npm 可以直接安装 nstater CLI 的最新版本。

```bash
npm install -g nstarter
```

## 使用方式

运行 `nstarter --help` 查看命令列表，`nstarter <命令> --help` 查看参数。`nstarter guide` 离线输出英文使用指南，`nstarter guide --lang zh-cn` 输出简体中文指南。

### 部署工程

运行 `nstarter deploy` 进入向导。可以预先传入部分参数，向导只补问缺项。目标目录必须为空或尚未创建。生成工程后，CLI 会初始化 Git 并创建首次提交。

自动化部署需要明确工程名、目标目录、模板及安装策略。例如使用模板默认模块并安装依赖：

```bash
nstarter deploy \
    ./demo \
    --name demo \
    --template npm-package \
    --non-interactive \
    --install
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

### 配置设定

`nstarter` 支持通过命令操作修改工具的配置参数，用于配置使用的模板等相关行为。

```bash
nstarter config set <key> <value>

Config nstarter options.

Positionals:
  key    The key to set value at.                            [string] [required]
  value  The value to set.                                   [string] [required]

Options:
      --help     Show help                                             [boolean]
  -v, --verbose  Show debug info.                                      [boolean]
      --version  Show version number                                   [boolean]
```

目前 `nstarter` 支持设置以下配置项：

|      设置      | 类型 | 说明 |
|:------------:|:---:|:---|
| `repo.<tag>` | string | 设定制定标签模板工程的 git 版本库 url。 |

`nstarter` 默认配置文件存储在本地用户 HOME 路径下 `~/.nstarter/config.json`。

### 查询模板和模块

`nstarter get templates` 列出本地缓存中的模板，`nstarter get template <name>` 查看模块、默认选择及依赖。两种资源拼法均可用于列表和详情。首次使用时先运行 `nstarter update` 准备缓存。

```bash
nstarter get template \
    npm-package \
    --format json
```

传入 `--module` 可在部署前校验选择，依赖缺失时一次列出所有需要补选的模块。`get` 和 `deploy` 的 JSON 输出均可通过 stdout 读取，诊断日志写入 stderr。

### 更新本地模板

通过 `nstarter update` 可以将指定工程模板的本地缓存更新到上游的最新状态。

```bash
nstarter update [repo]

Update local repository cache.

Positionals:
  repo  Template repository to update.                                  [string]

Options:
      --help     Show help                                             [boolean]
  -v, --verbose  Show debug info.                                      [boolean]
      --version  Show version number                                   [boolean]
```

### 基于模板升级本地工程

可以使用 `nstarter upgrade` 操作，将本地现有工程，按照模板所提供的包依赖进行升级操作。

```bash
nstarter upgrade [target]

Upgrade local project with template.

Positionals:
  target  Target project directory.                                     [string]

Options:
      --help      Show help                                            [boolean]
  -v, --verbose   Show debug info.                                     [boolean]
      --version   Show version number                                  [boolean]
  -r, --repo      Template repository to use.      [string] [default: "default"]
  -t, --template  Template to use.                                      [string]
  -s, --strict    Use strict version rule to upgrade.                  [boolean]
```

其中，使用严格模式 (strict) 可以将本地目标工程中的依赖包版本限定为与模板严格相等的状态，默认情况下，不启用严格模式，按照原始范围限定规则替换版本号。

### 清除本地模板缓存

使用 `nstarter clean` 可对本地模板缓存进行清理操作，通过制定模板标签清理指定模板。默认情况下清理所有模板的本地缓存。

```bash
nstarter clean [repo]

Clear local repository cache.

Positionals:
  repo  Repository to clear. Use "all" to clear all repositories.
                                                       [string] [default: "all"]

Options:
      --help     Show help                                             [boolean]
  -v, --verbose  Show debug info.                                      [boolean]
      --version  Show version number                                   [boolean]
```

### 删除模板配置

通过 `nstarter remove` 操作可删除配置的模板。此操作会同时删除模板配置，并清除缓存文件。
 
```bash
nstarter remove <repo>

Remove selected repository.

Positionals:
  repo  Repository to remove.               [string] [required] [default: "all"]

Options:
      --help     Show help                                             [boolean]
  -v, --verbose  Show debug info.                                      [boolean]
      --version  Show version number                                   [boolean]
```

## 模板开发

可以根据工程的实际需要，定制自己的 `nstarter` 模板工程，以满足不同场景下，统一项目开发规范的需求。

模板目录结构、模块配置和条件代码块的用法见[模板开发文档](https://nstarter-docs.jdydevelop.com/docs/extension/develop/templating/)。


## 许可

[MIT](./LICENSE)

----

Made on 🌍 with 💓.
