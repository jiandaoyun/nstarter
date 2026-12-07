import fs from 'node:fs';
import path from 'node:path';
import { CliError } from '../cli/error.js';
import { DEFAULT_REPO_TAG } from '../constants.js';
import { ProjectInstaller } from '../installer/index.js';
import { prompt } from '../prompts/prompt.js';
import { selectTemplate } from '../prompts/prompts.template.js';
import { getRepoPath, getTemplatePath, getTemplateReference, requireRepo } from '../repository.js';
import { createFile, destination, inside, openProject } from './add/utils.js';
import { planAdd } from './add/plan.js';
import type { IAddArguments, IAddReport } from './add/types.js';

/**
 * 仅从当前模板选择模块，依赖作为评估事项列出
 * @param project - 已加载并校验依赖图的模板
 * @param explicit - 调用者传入的模块名，省略时进入交互选择
 */
const chooseModules = async (project: ProjectInstaller, explicit?: string[]) => {
    let names = explicit;
    if (!names?.length) {
        if (!project.modules.length) {
            throw new CliError('NO_MODULES', 'The selected template declares no optional modules.');
        }
        const answer = await prompt<{ modules: string[] }>([{
            type: 'checkbox',
            name: 'modules',
            message: 'Select modules to add:',
            choices: project.modules.map((module) => ({
                name: module.label,
                value: module.name
            }))
        }]);
        names = answer.modules;
    }
    if (!names.length) {
        throw new CliError('MISSING_INPUT', 'Select at least one module.');
    }
    const available = new Map(project.modules.map((module) => [module.name, module]));
    return [...new Set(names)].map((name) => {
        const module = available.get(name);
        if (!module) {
            throw new CliError('UNKNOWN_MODULE', `Unknown module "${ name }".`);
        }
        return module;
    });
};

/**
 * 从当前模板分析模块追加，对通过预检的独立文件进行排他创建
 * @param args - 目标工程、缓存模板、显式模块和预览或交互选项
 */
export const addModules = async (args: IAddArguments) => {
    const { root, manifest } = openProject(args.target);
    const interactive = !args.nonInteractive && process.stdin.isTTY && process.stderr.isTTY;
    if (!interactive && (!args.template || !args.names?.length)) {
        throw new CliError('MISSING_INPUT', 'Provide --template and at least one module name for non-interactive add module.');
    }
    // 只读取所选仓库的缓存和当前工程，避免对正在使用的模板源目录执行追加
    const repo = args.repo ?? DEFAULT_REPO_TAG;
    requireRepo(repo);
    const template = await selectTemplate(repo, args.template);
    const source = fs.realpathSync(getTemplatePath(repo, template));
    const cache = fs.realpathSync(path.dirname(getRepoPath(repo)));
    const definition = fs.realpathSync(path.join(source, '.ns_template', 'module.conf.yml'));
    if (!inside(cache, source) || !inside(source, definition) || inside(cache, root)) {
        throw new CliError('INVALID_TARGET', 'Expected a cached template and a separate target project.');
    }
    const project = new ProjectInstaller(repo, template);
    const modules = await chooseModules(project, args.names);
    const report: IAddReport = {
        schemaVersion: 1,
        command: 'add',
        status: 'planned',
        target: root,
        template: {
            ...await getTemplateReference(repo, template),
            directory: source
        },
        modules: modules.map((module) => module.name),
        files: [],
        conflicts: [],
        review: []
    };
    const projectName = typeof manifest.name === 'string' ? manifest.name : undefined;
    const contents = planAdd(report, project, modules, cache, projectName);
    if (report.conflicts.length) {
        report.status = 'blocked';
        const message = report.conflicts
            .map((item) => `${ item.path }: ${ item.reason }`)
            .join('\n');
        const failure = new CliError('ADD_CONFLICT', message);
        failure.result = {
            ...report
        };
        throw failure;
    }
    if (args.dryRun) {
        return report;
    }

    // 预检全部通过后逐个复核父路径并创建，后续失败时保留已完成项的真实状态
    for (const file of report.files) {
        try {
            const target = destination(root, file.path, cache);
            const content = contents.get(file.path)!;
            createFile(target, content, file);
        } catch (error) {
            report.status = 'failed';
            const created = report.files
                .filter((item) => item.status === 'created')
                .map((item) => item.path);
            const pending = report.files
                .filter((item) => item.status === 'planned')
                .map((item) => item.path);
            const message = [
                `Cannot create ${ file.path }: ${ (error as Error).message }`,
                `Created: ${ created.join(', ') || '(none)' }`,
                `Pending: ${ pending.join(', ') }`
            ].join('\n');
            const failure = new CliError('ADD_WRITE_FAILED', message, {
                path: file.path
            }, 1);
            failure.result = {
                ...report
            };
            throw failure;
        }
    }
    report.status = 'applied';
    return report;
};
