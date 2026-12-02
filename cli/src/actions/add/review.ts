import fs from 'node:fs';
import path from 'node:path';
import _ from 'lodash';
import { loadTemplateYaml } from '../../installer/yaml.js';
import * as sections from '../../installer/sections.js';
import type { ProjectModule } from '../../installer/module.conf.js';
import { readableFile } from './utils.js';
import type { ILocatedValue, IReviewItem } from './types.js';

const maxInlineLength = 120;
const unreadable = Symbol('unreadable');

/**
 * 定位模块代码区段，行号从 1 开始，替代分支跟随所属的嵌套区段
 * @param lines - 模板文件的原始文本行
 * @param relative - 相对模板目录的路径
 * @param selected - 本次请求的模块名
 * @param owners - 声明整份文件的已选模块，其文件内的其他条件分支也需要查证
 */
export const sectionReview = (lines: string[], relative: string, selected: string[], owners: string[]) => {
    const stack: IReviewItem[] = [];
    const result: IReviewItem[] = [];
    for (const [index, line] of lines.entries()) {
        const marker = line.match(sections.moduleStart)?.[1];
        if (marker) {
            const item: IReviewItem = {
                kind: 'section',
                path: relative,
                modules: selected.filter((name) => owners.includes(name) || marker.split('|').includes(name)),
                marker,
                lines: [index + 1]
            };
            stack.push(item);
            if (item.modules.length) {
                result.push(item);
            }
            continue;
        }
        const current = stack.at(-1);
        if (!current) {
            continue;
        }
        // 标记与模板位置一起保留，agent 可以在同一缓存中查看上下文
        if (sections.altStart.test(line)) {
            current.alternatives ??= [];
            current.alternatives.push([index + 1]);
        } else if (sections.altEnd.test(line)) {
            current.alternatives?.at(-1)?.push(index + 1);
        } else if (line.match(sections.moduleEnd)?.[1] === current.marker) {
            current.lines?.push(index + 1);
            stack.pop();
        }
    }
    return result;
};

/**
 * 读取报告要核对的目标清单或配置，无法解析时仍可按位置查证
 * @param root - 目标工程根目录
 * @param relative - 清单或配置相对路径
 */
const currentDocument = (root: string, relative: string): unknown => {
    try {
        if (!readableFile(root, relative)) {
            return fs.lstatSync(path.join(root, relative), {
                throwIfNoEntry: false
            }) ? unreadable : undefined;
        }
        return parseDocument(relative, fs.readFileSync(path.join(root, relative), 'utf8'));
    } catch {
        return unreadable;
    }
};

/**
 * 按部署支持的配置格式解析模板或工程文件
 * @param relative - 含扩展名的相对文件路径
 * @param content - UTF-8 原文
 */
function parseDocument(relative: string, content: string): unknown {
    return relative.endsWith('.json') ? JSON.parse(content) : loadTemplateYaml(content);
}

/**
 * 保留短标量和缺失状态，大对象及多行内容交由 agent 按键读取
 * @param document - 已解析的内容，读取失败时传入 unreadable
 * @param key - 从根节点逐层定位的键
 */
const locate = (document: unknown, key: string[]): ILocatedValue => {
    if (document === unreadable) {
        return {
            state: 'unreadable'
        };
    }
    if (!_.has(document, key)) {
        return {
            state: 'missing'
        };
    }
    const value = _.get(document, key);
    if (value === null || typeof value === 'number' || typeof value === 'boolean' ||
        (typeof value === 'string' && value.length <= maxInlineLength && !/[\r\n]/.test(value))) {
        return {
            state: 'value',
            value
        };
    }
    return {
        state: 'location'
    };
};

/**
 * 收集清单和部署配置中受模块影响的键，未定位的声明保留模块定义作为线索
 * @param source - 本次使用的模板目录
 * @param target - 目标工程目录
 * @param files - 参与部署的配置文件路径，含根清单
 * @param modules - 明确选择的模块
 */
export const declarationReview = (source: string, target: string, files: string[], modules: ProjectModule[]) => {
    const review: IReviewItem[] = [];
    const needsConfig = modules.some((module) => module.config.length > 0);
    const docs = files.filter((file) => file === 'package.json' || needsConfig).map((file) => ({
        path: file,
        template: parseDocument(file, fs.readFileSync(path.join(source, file), 'utf8')),
        target: currentDocument(target, file)
    }));
    for (const module of modules) {
        // 包与脚本按原始键名定位，配置路径复用模板渲染器的 lodash 键路径规则
        const declarations = [
            ...module.packages.map((name) => ({
                kind: 'package' as const,
                name,
                keys: [['dependencies', name], ['devDependencies', name]]
            })),
            ...module.scripts.map((name) => ({
                kind: 'script' as const,
                name,
                keys: [['scripts', name]]
            })),
            ...module.config.map((name) => ({
                kind: 'config' as const,
                name,
                keys: [_.toPath(name)]
            }))
        ];
        for (const { kind, name, keys } of declarations) {
            let found = false;
            for (const doc of docs) {
                if ((kind === 'config') === (doc.path === 'package.json')) {
                    continue;
                }
                for (const key of keys) {
                    const expected = locate(doc.template, key);
                    if (expected.state !== 'missing') {
                        found = true;
                        review.push({
                            kind,
                            modules: [module.name],
                            path: doc.path,
                            key,
                            template: expected,
                            target: locate(doc.target, key)
                        });
                    }
                }
            }
            if (!found) {
                review.push({
                    kind,
                    modules: [module.name],
                    path: '.ns_template/module.conf.yml',
                    marker: name,
                    reason: 'Declared by the module; no matching template key was found.'
                });
            }
        }
        for (const dependency of module.dependencies) {
            review.push({
                kind: 'dependency',
                modules: [module.name],
                path: '.ns_template/module.conf.yml',
                marker: dependency
            });
        }
    }
    return review;
};
