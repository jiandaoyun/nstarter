import fs from 'fs-extra';
import inquirer from 'inquirer';

import type { ProjectInstaller } from '../installer/index.js';
import type { IDeployArguments, IDeployConf } from '../cli/types.js';
import type { CliError } from '../cli/error.js';
import { prompt } from './prompt.js';

/**
 * 校验部署目录，返回 true 或供向导与命令行共用的错误信息
 * @param target - 准备写入的目录路径，可以是尚未创建的目录
 */
export const validateTarget = (target: string) => {
    if (!target.trim()) {
        return 'Provide a target directory.';
    }
    if (fs.existsSync(target) && (!fs.statSync(target).isDirectory() || fs.readdirSync(target).length)) {
        return `Target "${ target }" must be an empty directory.`;
    }
    return true;
};

/**
 * 根据当前目录内容和项目名称生成向导的目录建议
 * @param name - 来自参数或本次向导的项目名称，用于非空工作目录下的子目录名
 */
const suggestTarget = (name: string) => {
    if (fs.readdirSync('.').length === 0) {
        return '.';
    }
    return `./${ name }`;
};

/**
 * 仅询问缺失的部署选项，合并显式参数并校验完整模块集合
 * @param args - 命令行已经提供的参数，向导只补问缺失项
 * @param project - 已加载的模板，提供模块分组及依赖校验
 * @param modules - 明确选择的模块列表。空数组表示全部取消，省略表示由用户勾选
 * @param install - true 表示安装，false 表示跳过，省略时询问
 * @returns 合并参数和向导答案后的部署计划
 */
export const promptProjectDeploy = async (args: IDeployArguments, project: ProjectInstaller,
    modules: string[] | undefined, install: boolean | undefined): Promise<IDeployConf> => {
    const choices = project.moduleGroups.filter((group) => group.modules.length).flatMap((group) => [
        new inquirer.Separator(group.label),
        ...group.modules.map((module) => ({
            name: module.label,
            value: module.name,
            checked: module.default
        }))
    ]);
    const answers = await prompt<IDeployConf>([{
        type: 'input',
        name: 'name',
        message: 'Name of application:',
        when: args.name === undefined,
        validate: (value) => !!value.trim() || 'Provide a project name.'
    }, {
        type: 'input',
        name: 'workdir',
        message: 'Project path:',
        when: args.target === undefined,
        default: (answers) => suggestTarget(args.name ?? answers.name ?? ''),
        validate: validateTarget
    }, {
        type: 'checkbox',
        name: 'modules',
        message: 'Select modules:',
        when: modules === undefined,
        choices,
        validate: (selected) => {
            try {
                project.selectModules(selected.map((choice) => String(choice.value)));
                return true;
            } catch (error) {
                return (error as CliError).message;
            }
        }
    }, {
        type: 'confirm',
        name: 'install',
        message: 'Install npm packages?',
        when: install === undefined,
        default: true
    }]);
    return {
        name: args.name ?? answers.name,
        workdir: args.target ?? answers.workdir,
        modules: project.selectModules(modules ?? answers.modules),
        install: install ?? answers.install
    };
};

/**
 * 展示即将执行的完整部署计划，返回用户的确认结果
 * @param repo - 模板仓库标签
 * @param template - 仓库内的模板名
 * @param plan - 将展示给用户确认的目标、模块和安装策略
 */
export const confirmDeploy = async (repo: string, template: string, plan: IDeployConf) => {
    const { confirm } = await prompt<{ confirm: boolean }>([{
        name: 'confirm',
        type: 'confirm',
        message: `Deploy ${ plan.name } to ${ plan.workdir } from ${ repo }/${ template }? ` +
            `Modules: ${ plan.modules.join(', ') || '(none)' }. npm install: ${ plan.install ? 'yes' : 'no' }.`,
        default: false
    }]);
    return confirm;
};
