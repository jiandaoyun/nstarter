#!/usr/bin/env node
import { runCli } from './cli/index.js';
import { CliError } from './cli/error.js';
import { writeJsonResult } from './cli/output.js';

try {
    await runCli();
} catch (error) {
    const failure = CliError.from(error);
    const args = process.argv.slice(2);
    if (args.includes('--format=json') || args[args.lastIndexOf('--format') + 1] === 'json') {
        writeJsonResult({
            ...failure.result,
            error: {
                code: failure.code,
                message: failure.message,
                ...failure.details
            }
        });
    } else {
        // 参数解析可能早于日志初始化，入口直接向 stderr 报告最终错误
        process.stderr.write(`${ failure.message }\n`);
    }
    process.exitCode = failure.exitCode;
}
