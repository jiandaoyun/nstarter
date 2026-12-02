import path from 'path';

import { CliError } from '../cli/error.js';
import * as RepoActions from './actions.repository.js';


/**
 * 检查模板是否存在
 * @param repoTag - 仓库标签
 * @param tplTag - 模板标签
 */
export const isTemplateExists = async (repoTag: string, tplTag: string): Promise<boolean> => {
    const templates = await RepoActions.getRepoTemplates(repoTag);
    return templates.some((tpl) => tpl.template === tplTag);
};

/**
 * 获取模板路径
 * @param repoTag - 仓库标签
 * @param tplTag - 模板标签
 */
export const getTemplatePath = (repoTag: string, tplTag: string) => {
    const repoPath = RepoActions.getRepoPath(repoTag);
    return path.join(repoPath, 'templates', tplTag);
};

/**
 * 校验模板属于指定仓库的缓存，缺失时给出模板查询命令
 * @param repo - 用于限定模板查找范围的仓库标签
 * @param template - 仓库 templates 目录下的模板名
 */
export const requireTemplate = async (repo: string, template: string) => {
    if (!await isTemplateExists(repo, template)) {
        throw new CliError('UNKNOWN_TEMPLATE',
            `Unknown template "${ template }" in "${ repo }". Run nstarter get templates --repo ${ repo }.`, {
                repo,
                template
            });
    }
};
