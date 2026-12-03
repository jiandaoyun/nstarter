/**
 * 携带稳定错误码、退出码和结构化上下文的命令行错误
 */
export class CliError extends Error {
    public result?: Record<string, unknown>;

    /**
     * 创建参数错误或指定退出码的执行错误
     * @param code - 供脚本判断失败原因的稳定标识
     * @param message - 用户可读的错误及修正建议
     * @param details - 错误相关的参数、模块名或目录，默认空对象
     * @param exitCode - 默认为参数错误 2，执行失败时传入 1
     */
    constructor(
        public readonly code: string,
        message: string,
        public readonly details: Record<string, unknown> = {},
        public readonly exitCode = 2
    ) {
        super(message);
    }

    /**
     * 将底层异常转换为可由命令入口报告的执行错误
     * @param error - 命令抛出的异常，已有的 CLI 错误保留原退出码
     */
    public static from(error: unknown) {
        return error instanceof CliError ? error :
            new CliError('EXECUTION_FAILED', error instanceof Error ? error.message : String(error), {}, 1);
    }
}
