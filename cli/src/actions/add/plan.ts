import fs from 'node:fs';
import path from 'node:path';
import { isUtf8 } from 'node:buffer';
import { globSync } from 'glob';
import { Minimatch } from 'minimatch';
import { dump } from 'js-yaml';
import _ from 'lodash';
import type { ProjectInstaller } from '../../installer/index.js';
import type { ProjectModule } from '../../installer/module.conf.js';
import { loadTemplateYaml } from '../../installer/yaml.js';
import { destination, readableFile, safeRelative } from './utils.js';
import { declarationReview, sectionReview } from './review.js';
import type { IAddReport, IFileContent } from './types.js';

const excluded = [
    '**/.git/**',
    '**/.nstarter/**',
    '**/.ns_template/**',
    '**/node_modules/**',
    'conf.d/config.override.*'
];
const configFile = /^conf\.d\/[^/]+\.(json|ya?ml)$/i;
const sectionMarker = /^\s*\/\/#(?:module|endmodule|alt|endalt)\b/m;

/**
 * 渲染确定的独立文件，保留二进制数据及直接复制类文件的字节
 * @param file - 模板文件相对路径
 * @param data - 本次扫描读取的模板内容
 * @param name - 当前工程名称，缺失时含 APP_NAME 的文本只能供核对
 */
const renderFile = (file: string, data: Buffer, name?: string) => {
    const copyVerbatim = !file.endsWith('.ts') && /(\.[tj]s|\.sh|makefile|\.(jpg|png|webp|zip))$/i.test(file);
    if (copyVerbatim || !isUtf8(data) || data.includes(0)) {
        return data;
    }
    let text = data.toString('utf8');
    if (!file.endsWith('.ts')) {
        // 仅替换可从当前清单确定的参数，保留其他模板表达式供 agent 查证
        if (/<%|{{(?!\s*APP_NAME\s*}})/.test(text) || (!name && /{{\s*APP_NAME\s*}}/.test(text))) {
            return undefined;
        }
        text = text.replace(/{{\s*APP_NAME\s*}}/g, () => name ?? '');
    }
    const normalized = text.replace(/\r\n?/g, '\n');
    const content = normalized && !normalized.endsWith('\n') ? normalized + '\n' : normalized;
    return Buffer.from(content);
};

/**
 * 展开已选模块的文件规则，同一目标由多个模块引用时只生成一条创建记录
 * @param modules - 本次显式选择的模块
 * @param report - 收集拒绝展开的路径，便于一次报告全部冲突
 */
const fileRules = (modules: ProjectModule[], report: IAddReport) => modules.flatMap((module) => module.files.flatMap((pattern) => {
    if (typeof pattern !== 'string' || !safeRelative(pattern)) {
        report.conflicts.push({
            path: String(pattern),
            reason: `Unsafe file rule in module "${ module.name }".`
        });
        return [];
    }
    const relative = pattern.replace(/^\.\//, '').replace(/\/$/, '');
    return {
        module: module.name,
        pattern,
        directoryPrefix: relative + '/',
        match: new Minimatch(relative, {
            dot: true,
            nonegate: true,
            platform: 'linux'
        }),
        used: false
    };
}));

/**
 * 收集条件区段及无法独立渲染的文件线索，返回可自动创建的内容
 * @param report - 用于收集位置和短声明的本次报告
 * @param file - 模板相对路径
 * @param owners - files 规则命中的已选模块名，空数组表示仅查找共享区段
 * @param data - 模板文件字节
 * @param configKeys - 全模板中需要按模块取舍的配置键
 * @param name - 当前工程清单中的名称
 */
const inspectFile = (report: IAddReport, file: string, owners: string[], data: Buffer, configKeys: string[], name?: string) => {
    let reason: string | undefined;
    const text = isUtf8(data) && !data.includes(0) ? data.toString('utf8') : '';
    if (sectionMarker.test(text)) {
        const sections = sectionReview(text.split(/\r\n?|\n/), file, report.modules, owners);
        report.review.push(...sections);
        if (!owners.length || sections.length) {
            return;
        }
        reason = 'File contains conditional sections.';
    } else if (!owners.length) {
        return;
    } else if (file === 'package.json') {
        reason = 'The project manifest requires review.';
    } else if (configFile.test(file)) {
        // 只有整份配置都与模块键选择无关时，才按部署的序列化规则创建
        const json = file.endsWith('.json');
        const config = json ? JSON.parse(text) : loadTemplateYaml(text);
        if (!configKeys.some((key) => _.has(config, key))) {
            const serialized = json ? JSON.stringify(config, null, 2) : dump(config, {
                indent: 2
            });
            return Buffer.from(serialized + '\n');
        }
        reason = 'This configuration contains module-dependent keys.';
    } else {
        const content = renderFile(file, data, name);
        if (content !== undefined) {
            return content;
        }
        reason = 'Requires template parameters that cannot be resolved from the project.';
    }
    report.review.push({
        kind: 'file',
        modules: owners,
        path: file,
        reason
    });
    return undefined;
};

/**
 * 只在模板根目录内枚举文件，预检所有独立文件并生成待查证事项
 * @param report - 当前计划，文件和冲突按模板路径稳定排序
 * @param project - 用于共享部署排除规则的模板定义
 * @param modules - 本次选择，不推断工程历史
 * @param cache - 仓库缓存真实位置，供目标目录检查
 * @param name - 目标工程当前名称，省略时不替换名称参数
 */
export const planAdd = (report: IAddReport, project: ProjectInstaller, modules: ProjectModule[], cache: string, name?: string) => {
    const source = report.template.directory;
    const rules = fileRules(modules, report);
    const configKeys = project.modules.flatMap((module) => module.config);
    const contents = new Map<string, IFileContent>();
    const destinations = new Set<string>();
    const documents: string[] = [];
    const paths = globSync('**/*', {
        cwd: source,
        dot: true,
        nodir: true,
        posix: true,
        follow: false,
        ignore: [...excluded, ...project.ignoredFiles]
    }).sort();

    // 模板规则仅匹配已枚举的相对路径，不将声明用作跨目录的文件系统查询
    for (const file of paths) {
        const matches = rules.filter((rule) => rule.match.match(file) || file.startsWith(rule.directoryPrefix));
        for (const rule of matches) {
            rule.used = true;
        }
        const owners = [...new Set(matches.map((rule) => rule.module))];
        const document = file === 'package.json' || configFile.test(file);
        if (!owners.length && !document && !file.endsWith('.ts')) {
            continue;
        }
        if (!readableFile(source, file)) {
            if (owners.length || document) {
                report.conflicts.push({
                    path: file,
                    reason: 'Expected a regular file within the template.'
                });
            }
            continue;
        }
        if (document) {
            documents.push(file);
        }
        const absolute = path.join(source, file);
        const templateData = fs.readFileSync(absolute);
        const data = inspectFile(report, file, owners, templateData, configKeys, name);
        if (data === undefined) {
            continue;
        }
        report.files.push({
            path: file,
            modules: owners,
            status: 'planned'
        });
        try {
            // 检查真实目标别名，多个候选不能通过链接写入同一位置
            const target = destination(report.target, file, cache);
            const identity = process.platform === 'win32' ? target.toLowerCase() : target;
            if (destinations.has(identity)) {
                throw new Error('Multiple template paths resolve to the same destination.');
            }
            destinations.add(identity);
            contents.set(file, {
                data,
                mode: fs.statSync(absolute).mode
            });
        } catch (error) {
            report.conflicts.push({
                path: file,
                reason: (error as Error).message
            });
        }
    }
    // 未匹配的文件声明也给出位置，避免把模板定义缺项当作已完成
    for (const rule of rules.filter((item) => !item.used)) {
        report.review.push({
            kind: 'file',
            path: '.ns_template/module.conf.yml',
            modules: [rule.module],
            marker: rule.pattern,
            reason: 'No deployable file matched this declaration.'
        });
    }
    report.review.push(...declarationReview(source, report.target, documents, modules));
    return contents;
};
