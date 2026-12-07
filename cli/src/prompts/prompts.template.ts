import { DEFAULT_REPO_TAG } from '../constants.js';
import { getRepoTemplates } from '../actions/actions.repository.js';
import { requireTemplate } from '../actions/actions.template.js';
import { listRepoTags, requireRepo } from '../repository.js';
import { CliError } from '../cli/error.js';
import { prompt } from './prompt.js';

/**
 * 解析显式仓库或默认仓库；需要选择时从已配置标签中询问
 * @param explicitRepo - 显式仓库标签。省略时按模板选择或可用仓库推断
 * @param explicitTemplate - 显式模板名。仅指定模板时使用 default 仓库
 */
export const selectRepository = async (explicitRepo?: string, explicitTemplate?: string) => {
    const repos = listRepoTags();
    if (explicitRepo || explicitTemplate || repos.length <= 1) {
        const repo = explicitRepo ?? (explicitTemplate ? DEFAULT_REPO_TAG : repos[0]) ?? DEFAULT_REPO_TAG;
        requireRepo(repo);
        return repo;
    }
    const { repo } = await prompt<{ repo: string }>([{
        name: 'repo',
        type: 'select',
        message: 'Template repository:',
        choices: repos,
        default: DEFAULT_REPO_TAG
    }]);
    return repo;
};

/**
 * 从已准备的仓库缓存中校验指定模板或交互选择模板
 * @param repo - 已完成缓存准备的仓库标签
 * @param template - 显式模板名。省略时显示仓库内的可用模板
 */
export const selectTemplate = async (repo: string, template?: string) => {
    if (template !== undefined) {
        await requireTemplate(repo, template);
        return template;
    }
    const choices = (await getRepoTemplates(repo)).map((item) => item.template);
    if (!choices.length) {
        throw new CliError('NO_TEMPLATES', `No templates in repository "${ repo }". Run nstarter update ${ repo }.`);
    }
    const answer = await prompt<{ template: string }>([{
        name: 'template',
        type: 'select',
        message: 'Template to use:',
        choices
    }]);
    return answer.template;
};
