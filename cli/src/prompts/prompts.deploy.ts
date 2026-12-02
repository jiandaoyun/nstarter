import _ from 'lodash';
import fs from 'fs-extra';
import type { DistinctQuestion } from 'inquirer';
import inquirer from 'inquirer';

import type { ProjectInstaller } from '../installer/index.js';
import type { IDeployArguments, IDeployConf, INpmInstallConf } from '../cli/index.js';
import { prompt } from './prompt.js';

/**
 * 生成部署交互问题
 * @param args
 * @param project
 */
const getDeployQuestions = (args: IDeployArguments, project: ProjectInstaller): DistinctQuestion<IDeployConf>[] => {
    const moduleLabelMap: Record<string, string> = {};
    const moduleDependencyMap: Record<string, string[]> = {};
    const moduleChoices = project.moduleGroups.flatMap((group) => {
        if (!group.modules.length) {
            return [];
        }
        const choices = group.modules.map((module) => {
            moduleLabelMap[module.name] = module.label;
            moduleDependencyMap[module.name] = module.dependencies;
            return {
                name: module.label,
                value: module.name,
                checked: module.default
            };
        });
        return [new inquirer.Separator(`- ${ group.label }`), ...choices];
    });

    return [{
        // 设定项目名称
        type: 'input',
        name: 'name',
        message: 'Name of application:',
        when: !args.name,
        validate: (name) => {
            if (_.isEmpty(name)) {
                return 'Name should not be empty';
            }
            return true;
        }
    }, {
        // 设定工程部署目录
        type: 'input',
        name: 'workdir',
        message: 'Project path:',
        default: (answers) => {
            let path = './';
            if (!_.isEmpty(fs.readdirSync(path))) {
                path += answers.name || '';
            }
            return path;
        },
        when: !args.target,
        validate: (path: string) => {
            if (_.isEmpty(path)) {
                return 'param should not be empty.';
            }
            if (!fs.pathExistsSync(path)) {
                return true;
            }
            if (!_.isEmpty(fs.readdirSync(path))) {
                return `"${ path }" is not empty.`;
            }
            return true;
        }
    }, {
        // 选择选装模块组件
        type: 'checkbox',
        name: 'modules',
        message: 'Select modules:',
        when: moduleChoices.length > 0,
        pageSize: moduleChoices.length,
        choices: moduleChoices,
        validate: (selected) => {
            // 模块依赖校验
            const selectedSet = new Set(selected.map((choice) => String(choice.value)));
            for (const name of selectedSet) {
                const missing = moduleDependencyMap[name].find((dependency) => !selectedSet.has(dependency));
                if (missing) {
                    return `Module "${ moduleLabelMap[name] }" depends on "${ moduleLabelMap[missing] }".`;
                }
            }
            return true;
        }
    }, {
        // 确认执行安装
        type: 'confirm',
        name: 'confirm',
        message: 'Confirm initialized now?',
        when: !args.yes,
        default: false
    }];
};

/**
 * npm 安装初始化提示选项
 */
const npmInstallQuestions: DistinctQuestion<INpmInstallConf>[] = [{
    // 确认执行 npm 初始化
    type: 'confirm',
    name: 'npm',
    message: 'Install npm packages now?',
    default: true
}];


/**
 * 生成部署交互问题
 * @param args
 * @param project
 */
export const promptProjectDeploy = async (args: IDeployArguments, project: ProjectInstaller): Promise<IDeployConf> => {
    const answers = await prompt<IDeployConf>(getDeployQuestions(args, project));
    return {
        ...answers,
        name: args.name ?? answers.name,
        workdir: args.target ?? answers.workdir
    };
};

/**
 * 确认是否需要安装 npm
 */
export const promptNpmInstall = async () => {
    return await prompt<INpmInstallConf>(npmInstallQuestions);
};
