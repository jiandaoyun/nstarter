import os from 'os';
import { Logger, LogLevel } from 'nstarter-core';
import winston, { format } from 'winston';
import RotateFileTransport from 'winston-daily-rotate-file';

// 自定义日志格式化
const formatter = format.printf((info) => {
    let output = `${ info.timestamp } - [${ info.level }] ${ info.message }`;
    if (info.error) {
        output = `${ output }${ os.EOL }\t${ (info.error as Error).stack }`;
    }
    return output;
});

const levelFormatter = winston.format((info) => {
    info.level = info.level.toUpperCase();
    return info;
});

// 控制台日志输出
const consoleTransport = new winston.transports.Console({
    level: LogLevel.info,
    stderrLevels: [
        LogLevel.error,
        LogLevel.warn,
        LogLevel.info,
        LogLevel.debug
    ],
    format: format.combine(
        levelFormatter(),
        winston.format.colorize(),
        format.timestamp(),
        formatter
    )
});

// 文件日志输出
const baseFileLogOptions = {
    dirname: './log/',
    zippedArchive: true,
    maxFiles: 1
};

/**
 * 在需要写文件日志的命令中延迟打开日志文件
 */
const createFileTransport = () => new RotateFileTransport({
    ...baseFileLogOptions,
    level: LogLevel.debug,
    datePattern: 'YYYY-MM-DD',
    filename: 'deploy_%DATE%.log',
    format: format.combine(
        format.timestamp(),
        formatter
    )
});

/**
 * 初始化日志组件
 * @param verbose - 是否输出调试级别的命令日志
 * @param logToFile - 是否创建轮转日志文件，查询与部署命令仅使用标准错误流
 */
export const initLogger = (verbose: boolean, logToFile: boolean) => {
    consoleTransport.level = verbose ? LogLevel.debug : LogLevel.info;
    Logger.registerTransport(consoleTransport);
    if (logToFile) {
        Logger.registerTransport(createFileTransport());
    }
};
