import { DEFAULT_REPO_TAG } from '../constants.js';
import { CliError } from '../cli/error.js';
import type { IModuleArguments } from '../cli/types.js';
import { ProjectInstaller } from '../installer/index.js';
import type { ITemplateConf } from '../types.js';
import * as RepoActions from './actions.repository.js';
import { requireTemplate } from './actions.template.js';

interface IGetArguments extends IModuleArguments {
    name?: string;
    repo?: string;
}

/**
 * 读取缓存模板列表或详情，使用部署规则校验指定的模块组合
 * @param args - 查询范围、可选模板名和模块选择。省略名称时列出缓存模板
 */
export const getTemplates = async (args: IGetArguments) => {
    // 空数组表示显式取消所有模块，undefined 表示只查询模板
    const selection = args.noModules ? [] : args.module;
    if (args.name === undefined) {
        if (selection) {
            throw new CliError('INVALID_ARGUMENT', 'Provide a template name to validate a module selection.');
        }
        if (args.repo !== undefined) {
            RepoActions.requireRepo(args.repo);
        }
        // 逐仓库扫描本地缓存，限制同时进行的目录遍历，并保留跨仓库的同名模板
        const repos = args.repo === undefined ? RepoActions.listRepoTags() : [args.repo];
        const items: ITemplateConf[] = [];
        for (const repo of repos) {
            const templates = await RepoActions.getRepoTemplates(repo);
            for (const template of templates) {
                items.push(template);
            }
        }
        return {
            items
        };
    }
    // 详情只读取指定仓库的模板，省略仓库时沿用部署命令的默认值
    const repo = args.repo ?? DEFAULT_REPO_TAG;
    RepoActions.requireRepo(repo);
    await requireTemplate(repo, args.name);
    const project = new ProjectInstaller(repo, args.name);
    const modules = project.modules.map(({ name, label, type, dependencies }) => ({
        name,
        label,
        type,
        dependencies
    }));
    // 只有显式选择才触发部署时的依赖校验，普通详情查询返回模板声明
    const selectedModules = selection && project.selectModules(selection);
    return {
        repo,
        template: args.name,
        modules,
        defaultModules: project.defaultModules,
        selectedModules
    };
};
