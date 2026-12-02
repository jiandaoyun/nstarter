# 控制台输出规范

CLI 使用 `stdout` 返回可由用户、管道或 agent 读取的命令结果，使用 `stderr` 显示执行过程和交互提示。

## 输出方式

| 场景 | 写入方式 | 输出流 |
| --- | --- | --- |
| 文本结果，如模板列表、部署摘要、离线指南 | Action 返回数据，命令处理器使用 `writeTextResult` 输出文本 | `stdout` |
| JSON 结果，如模块选择校验结果 | 命令处理器使用 `writeJsonResult` 一次写入完整对象 | `stdout` |
| 运行日志，如仓库更新进度、Git 和 npm 的子进程诊断 | 使用 `Logger` 记录相应级别的日志 | `stderr` |
| 交互提问，如选择模板、确认部署 | 使用共用的 `prompt` 实例 | `stderr` |
| 文本模式下的最终错误 | 抛出错误，由 CLI 入口直接写出错误消息，以覆盖日志初始化前的参数错误 | `stderr` |
| JSON 模式下的最终错误 | 抛出错误，由 CLI 入口使用 `writeJsonResult` 返回带有 `error.code` 和 `error.message` 的对象 | `stdout` |

CLI 源码统一使用上述接口，包内 ESLint 的 `no-console` 规则禁止直接调用 `console.*`。

## 控制台日志级别

| 级别 | 使用场景 | 显示条件 |
| --- | --- | --- |
| `debug` | 排查问题所需的细节，如执行的 Git 命令、复制的文件路径 | 开启 `--verbose` |
| `info` | 正常执行进度，如开始克隆仓库、开始安装依赖 | 默认显示 |
| `warn` | 值得关注且可以继续处理的情况，如本地仓库缓存缺失后尝试初始化 | 默认显示 |
| `error` | 已发生的操作错误，如升级时读取本地模板失败 | 默认显示 |

> [!NOTE]
>
> - 四个日志级别都写入 `stderr`。`--verbose` 只改变控制台显示的日志级别。
> - `get` 和 `deploy` 使用 `--format json` 时，`stdout` 只包含一个 JSON 对象。运行日志和交互提示仍可在终端查看。
> - agent 使用进程退出码判断命令是否成功。出现 `stderr` 输出也可能只是正常进度。

下面的命令将模板查询结果保存为 JSON，诊断日志仍显示在终端。

```sh
nstarter get templates \
  --format json \
  --verbose \
  > templates.json
```
