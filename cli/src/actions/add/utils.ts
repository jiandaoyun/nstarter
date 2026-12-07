import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { CliError } from '../../cli/error.js';
import type { IAddFile, IFileContent } from './types.js';

const reserved = new Set([
    '.git',
    '.nstarter',
    '.ns_template',
    'node_modules'
]);

const unsupportedLinkCodes = new Set([
    'EPERM',
    'ENOTSUP',
    'EOPNOTSUPP',
    'ENOSYS'
]);

/**
 * 检查解析后的绝对路径是否仍在给定目录内
 * @param root - 已规范化的根目录
 * @param file - 要检查的绝对路径
 */
export const inside = (root: string, file: string) => {
    const relative = path.relative(root, file);
    return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

/**
 * 校验模板路径或文件规则，保留合法的相对 glob 表达式
 * @param relative - 以模板根目录为基准的文件路径或匹配规则
 */
export const safeRelative = (relative: string) =>
    !!relative && !path.win32.isAbsolute(relative) && !/[:\\\0]/.test(relative) &&
    relative.split('/').every((part) => part !== '..' && !reserved.has(part.toLowerCase()));

/**
 * 在读取清单、代码或配置前确认普通文件在指定根目录内
 * @param root - 模板或目标工程的真实目录
 * @param relative - 相对根目录的文件路径
 */
export const readableFile = (root: string, relative: string) => {
    const file = path.join(root, relative);
    if (!safeRelative(relative) || !fs.lstatSync(file, {
        throwIfNoEntry: false
    })?.isFile()) {
        return false;
    }
    const physical = fs.realpathSync(file);
    return inside(root, physical) && safeRelative(path.relative(root, physical).split(path.sep).join('/'));
};

/**
 * 检查目标文件的父目录、真实位置及占用状态
 * @param root - 目标工程的真实目录
 * @param relative - 模板文件的相对路径
 * @param cache - 禁止写入的仓库缓存目录
 */
export const destination = (root: string, relative: string, cache: string) => {
    if (!safeRelative(relative)) {
        throw new Error('Unsafe relative path.');
    }
    // 沿用模板目录结构，缺失的目录或被文件占用的父路径交给调用者处理
    const parent = path.dirname(path.join(root, relative));
    const stat = fs.statSync(parent, {
        throwIfNoEntry: false
    });
    if (!stat?.isDirectory()) {
        throw new Error(`Parent is missing or not a directory: ${ path.relative(root, parent) || '.' }`);
    }
    const file = path.join(fs.realpathSync(parent), path.basename(relative));
    const physical = path.relative(root, file).split(path.sep).join('/');
    if (!inside(root, file) || inside(cache, file) || !safeRelative(physical)) {
        throw new Error('Destination is outside the project or inside a protected directory.');
    }
    if (fs.lstatSync(file, {
        throwIfNoEntry: false
    })) {
        throw new Error('Destination already exists.');
    }
    return file;
};

/**
 * 写完临时文件后排他创建目标名称，保留同名文件及其内容
 * @param file - 创建前再次校验的目标绝对路径
 * @param content - 预检时已生成的内容和模板文件权限
 * @param entry - 排他创建成功后立即更新的报告条目
 */
export const createFile = (file: string, content: IFileContent, entry: IAddFile) => {
    const temporary = path.join(path.dirname(file), `.nstarter-${ randomUUID() }.tmp`);
    const fd = fs.openSync(temporary, 'wx', content.mode);
    try {
        try {
            fs.writeFileSync(fd, content.data);
        } finally {
            fs.closeSync(fd);
        }
        if (path.relative(path.dirname(file), fs.realpathSync(path.dirname(file))) !== '') {
            throw new Error('Destination directory changed during creation.');
        }
        try {
            fs.linkSync(temporary, file);
        } catch (error) {
            // 部分卷不支持硬链接，仍通过排他复制保护后来出现的同名文件
            if (!(error instanceof Error && 'code' in error && unsupportedLinkCodes.has(String(error.code)))) {
                throw error;
            }
            fs.copyFileSync(temporary, file, fs.constants.COPYFILE_EXCL);
        }
        entry.status = 'created';
    } finally {
        fs.unlinkSync(temporary);
    }
};

/**
 * 校验目标已有工程并读取当前清单
 * @param target - 调用目录下的工程位置，省略时使用当前目录
 */
export const openProject = (target = '.') => {
    try {
        const root = fs.realpathSync(target);
        if (!readableFile(root, 'package.json')) {
            throw new Error('Expected a regular package.json.');
        }
        const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
            throw new Error('Expected a package.json object.');
        }
        return {
            root,
            manifest
        };
    } catch (error) {
        throw new CliError('INVALID_TARGET', `Invalid project "${ target }": ${ (error as Error).message }`, {
            target
        });
    }
};
