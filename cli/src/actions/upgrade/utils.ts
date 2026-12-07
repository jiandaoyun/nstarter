import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { CliError } from '../../cli/error.js';
import { DEFAULT_REPO_TAG } from '../../constants.js';
import { getRepoPath, getTemplatePath, requireRepo } from '../../repository.js';
import type { IUpgradeArguments } from './types.js';

/**
 * 判断路径是否位于受保护目录内，包含目录本身
 * @param directory - 已解析的目录绝对路径
 * @param file - 已解析的待比较路径
 */
const containsPath = (directory: string, file: string) => {
    const relative = path.relative(directory, file);
    return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

/**
 * 校验报告目的地，解析父目录链接并拒绝覆盖工程及模板源文件
 * @param output - 相对于调用目录或绝对的报告路径
 * @param protectedFiles - 工程清单及模板记录的绝对路径
 * @param protectedDirs - 模板缓存及所用模板的真实目录
 */
const validateReportPath = (output: string, protectedFiles: string[], protectedDirs: string[]) => {
    try {
        // 父目录可能是符号链接，先解析其真实位置再判断输出边界
        const parent = fs.realpathSync(path.dirname(path.resolve(output)));
        const file = path.join(parent, path.basename(output));
        const stat = fs.lstatSync(file, {
            throwIfNoEntry: false
        });
        if (!output.trim() || (stat && !stat.isFile()) || protectedDirs.some((dir) => containsPath(dir, file))) {
            throw new Error('Choose a report file outside the template cache.');
        }
        for (const protectedFile of protectedFiles) {
            // 目标尚未创建时比较路径，已存在时同时识别指向同一文件的硬链接
            const existing = fs.statSync(protectedFile, {
                throwIfNoEntry: false
            });
            if (path.relative(protectedFile, file) === '' ||
                (stat && existing && stat.dev === existing.dev && stat.ino === existing.ino)) {
                throw new Error('The destination is a protected project file.');
            }
        }
        fs.accessSync(parent, fs.constants.W_OK);
        return file;
    } catch (error) {
        throw new CliError('INVALID_REPORT_PATH', `Invalid report path "${ output }": ${ (error as Error).message }`, {
            path: output
        });
    }
};

/**
 * 读取工程记录中用于定位模板的字段，缺失记录时使用命令参数
 * @param file - 工程内的 .nstarter/project.json
 */
const readProjectRecord = (file: string): Pick<IUpgradeArguments, 'repo' | 'template'> => {
    if (!fs.existsSync(file)) {
        return {};
    }
    try {
        const record = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!record || typeof record !== 'object' || Array.isArray(record) ||
            (record.repo !== undefined && typeof record.repo !== 'string') ||
            (record.template !== undefined && typeof record.template !== 'string')) {
            throw new Error('Expected string repo and template fields.');
        }
        return record;
    } catch (error) {
        throw new CliError('INVALID_PROJECT_RECORD', `Invalid project record "${ file }": ${ (error as Error).message }`, {
            path: file
        });
    }
};

/**
 * 从显式参数和工程记录定位缓存模板，在写入前校验工程及报告路径
 * @param args - 目标目录、可选的仓库和模板名及报告目的地
 */
export const resolveUpgradePaths = (args: IUpgradeArguments) => {
    // 先确认目标清单是普通文件，避免将模板写入链接指向的其他工程
    const target = args.target ?? '.';
    const manifestPath = path.resolve(target, 'package.json');
    if (!fs.lstatSync(manifestPath, {
        throwIfNoEntry: false
    })?.isFile()) {
        throw new CliError('INVALID_TARGET', `Expected a regular package.json in "${ target }".`, {
            target
        });
    }
    const root = fs.realpathSync(target);
    // 命令参数逐项覆盖工程记录，旧工程可直接指定模板并使用默认仓库
    const recordDir = path.join(root, '.nstarter');
    const recordPath = path.join(fs.existsSync(recordDir) ? fs.realpathSync(recordDir) : recordDir, 'project.json');
    const record = args.repo !== undefined && args.template !== undefined ? {} : readProjectRecord(recordPath);
    const repo = args.repo ?? record.repo ?? DEFAULT_REPO_TAG;
    const template = args.template ?? record.template;
    requireRepo(repo);
    // 模板名限定为仓库中的单层目录，升级只读取已缓存的清单
    if (!template || path.basename(template) !== template || /[/\\]/.test(template) || template === '.' || template === '..') {
        throw new CliError('INVALID_TEMPLATE', `Provide a template name. Run nstarter get templates --repo ${ repo }.`);
    }
    const templateDir = getTemplatePath(repo, template);
    const upstreamPath = path.join(templateDir, 'package.json');
    if (!fs.existsSync(upstreamPath)) {
        throw new CliError('UNKNOWN_TEMPLATE', `Missing cached template "${ repo }/${ template }". Run nstarter update ${ repo } and nstarter get templates --repo ${ repo }.`, {
            repo,
            template
        });
    }
    // 用真实路径识别缓存目录及链接后的模板目录，避免升级时修改上游
    const protectedDirs = [
        fs.realpathSync(path.dirname(getRepoPath(repo))),
        fs.realpathSync(templateDir)
    ];
    if (protectedDirs.some((dir) => containsPath(dir, root))) {
        throw new CliError('INVALID_TARGET', 'The target must be outside the template cache.', {
            target
        });
    }
    // 报告路径按调用目录解析，预览和执行都需要保护工程记录与两份清单
    const protectedFiles = [
        path.join(root, 'package.json'),
        recordPath,
        fs.realpathSync(upstreamPath)
    ];
    const output = args.output === undefined ? undefined : validateReportPath(args.output, protectedFiles, protectedDirs);
    return {
        target,
        manifestPath,
        repo,
        template,
        upstreamPath,
        output
    };
};

/**
 * 在同目录完成临时文件写入后替换目标，写入失败时清理临时文件
 * @param file - 经校验的目标文件
 * @param content - 完整 UTF-8 文本
 */
export const writeAtomic = (file: string, content: string) => {
    const mode = fs.statSync(file, {
        throwIfNoEntry: false
    })?.mode;
    const temporary = path.join(path.dirname(file), `.nstarter-${ randomUUID() }.tmp`);
    const fd = fs.openSync(temporary, 'wx', mode);
    // 关闭临时文件后再替换，避免写入错误时留下半份清单或报告
    try {
        try {
            fs.writeFileSync(fd, content);
            if (mode !== undefined) {
                fs.fchmodSync(fd, mode);
            }
        } finally {
            fs.closeSync(fd);
        }
        fs.renameSync(temporary, file);
    } finally {
        fs.rmSync(temporary, {
            force: true
        });
    }
};
