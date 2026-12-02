import _ from 'lodash';
import { Logger } from 'nstarter-core';
import type { DistinctQuestion } from 'inquirer';

import type { IDeployArguments, ITemplateConf } from '../cli/index.js';
import { DEFAULT_REPO_TAG } from '../constants.js';
import { RepoActions, TemplateActions } from '../actions/index.js';
import { prompt } from './prompt.js';

/**
 * 获取模板选择交互问题
 */
const getTemplateQuestions = (): DistinctQuestion<ITemplateConf>[] =>
    [{
        name: 'repo',
        type: 'select',
        message: 'Template repository:',
        default: DEFAULT_REPO_TAG,
        when: RepoActions.listRepoTags().length > 1,
        choices: RepoActions.listRepoTags().filter((tag) => RepoActions.isRepoExisted(tag))
    }, {
        name: 'template',
        type: 'select',
        message: 'Template to use:',
        default: '',
        choices: async (answers) => {
            const templates = await RepoActions.getRepoTemplates(answers.repo || DEFAULT_REPO_TAG);
            return _.map(templates, (tpl) => {
                let name = tpl.template;
                if (tpl.repo !== DEFAULT_REPO_TAG) {
                    name += ` (${ tpl.repo })`;
                }
                return {
                    name,
                    value: tpl.template
                };
            });
        }
    }];


/**
 * 模板选择
 * @param args
 * @param prompt
 */
export const promptTemplateSelect = async (args: IDeployArguments): Promise<ITemplateConf> => {
    let repoTag = args.repo!;
    let tplTag = args.template;
    if (tplTag && !await TemplateActions.isTemplateExists(repoTag, tplTag)) {
        Logger.warn(`Could not find template "${ tplTag } (${ repoTag })".`);
        tplTag = undefined;
    }
    if (!tplTag) {
        const answers = await prompt<ITemplateConf>(getTemplateQuestions());
        repoTag = answers.repo || DEFAULT_REPO_TAG;
        tplTag = answers.template;
    }
    return {
        repo: repoTag,
        template: tplTag
    };
};
