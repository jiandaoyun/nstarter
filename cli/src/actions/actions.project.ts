import fs from 'fs-extra';
import path from 'path';
import _ from 'lodash';
import { CliError } from '../cli/error.js';
import * as RepoActions from './actions.repository.js';
import { Logger } from 'nstarter-core';

import {
    DEFAULT_REPO_TAG,
    NON_INTERACTIVE_GIT_ENV
} from '../constants.js';
import type { IDependencyMap, IPackageConf, TDependencyType } from '../installer/index.js';
import * as TemplateActions from './actions.template.js';
import type { IDeployArguments } from '../cli/index.js';
import { ProjectInstaller } from '../installer/index.js';
import { confirmDeploy, promptProjectDeploy, promptRepoUpdate, selectRepository, selectTemplate, validateTarget } from '../prompts/index.js';


/**
 * 读取 package.json
 * @param pkgDir - package.json 文件目录
 */
export const loadPkg = (pkgDir: string) => {
    const pkgPath = path.join(pkgDir, './package.json');
    if (!fs.existsSync(pkgPath)) {
        throw new Error(`"package.json" not found at "${ pkgPath }"`);
    }
    return JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
};

/**
 * 保存 package.json
 * @param pkgDir - package.json 目录
 * @param pkg - package 配置
 */
export const savePkg = (pkgDir: string, pkg: IPackageConf) => {
    const pkgPath = path.join(pkgDir, './package.json');
    fs.writeJsonSync(pkgPath, pkg, {
        spaces: 2
    });
};

/**
 * 获取版本号信息
 * @param version
 */
export const getSemVer = (version?: string) => {
    if (!version) {
        return;
    }
    return version.match(/^([\^~]?)(?<version>[\w.-]+)/)?.groups!['version'];
};

/**
 * 替换工程中的包依赖
 * @param tgtDeps - 被修改的目标原始依赖
 * @param tplDeps - 模板依赖
 * @param isStrict - 是否严格取代
 */
export const replacePkgDependency = (tgtDeps: IDependencyMap, tplDeps: IDependencyMap, isStrict: boolean) => {
    for (const key in tgtDeps) {
        if (!tgtDeps[key]) {
            continue;
        }
        const tplVer = tplDeps[key];
        const isStdVer = !/[<>]/.test(tplVer);
        if (!isStrict && isStdVer) {
            // 宽松版本模式下，只替换 semver 版本数字，不变更范围限定模式
            const newVer = getSemVer(tplVer);
            const oriVer = getSemVer(tgtDeps[key]);
            if (newVer && oriVer && oriVer !== newVer) {
                Logger.info(`upgrade [${ key }] ${ oriVer } -> ${ newVer }`);
                tgtDeps[key] = tgtDeps[key].replace(oriVer, newVer);
            }
        } else {
            // 直接替换模模板版本
            tgtDeps[key] = tplVer;
        }
    }
    return tgtDeps;
};

/**
 * 升级工程 package 配置s
 * @param tgtPkg - 被修改的目标 package 配置
 * @param tplPkg - 模板 package 配置
 * @param isStrict - 是否严格取代
 */
export const upgradePkg = (tgtPkg: IPackageConf, tplPkg: IPackageConf, isStrict: boolean) => {
    const upgradeDepTypes: TDependencyType[] = [
        'dependencies',
        'devDependencies',
        'peerDependencies'
    ];
    for (const depType of upgradeDepTypes) {
        if (tgtPkg[depType] && tplPkg[depType]) {
            tgtPkg[depType] = replacePkgDependency(tgtPkg[depType]!, tplPkg[depType]!, isStrict);
        }
    }
    return tgtPkg;
};


/**
 * 基于模板工程更新目标工程
 * @param target - 目标工程目录位置
 * @param repoTag - 仓库标签，默认为 default
 * @param tplTag - 模板标签
 * @param isStrict - 是否严格取代
 */
export const upgradeWithTemplate = (target = './', repoTag = DEFAULT_REPO_TAG, tplTag = '', isStrict = false) => {
    const templatePath = TemplateActions.getTemplatePath(repoTag, tplTag);
    if (!fs.pathExistsSync(templatePath) || _.isEmpty(fs.readdirSync(templatePath))) {
        Logger.error('Could not find local template cache');
        return;
    }
    try {
        const newPkg = upgradePkg(
            loadPkg(target),
            loadPkg(path.join(templatePath, './')),
            isStrict,
        );
        savePkg(target, newPkg);
    } catch (err) {
        Logger.error((err as Error).message);
    }
};

/**
 * 判断是否仍需向导补充输入，在禁止提问时列出缺少的选项
 * @param fields - 尚未提供的选项名称，空列表表示输入完整
 * @param interactive - 当前终端和调用模式是否允许询问用户
 */
const needsWizard = (fields: string[], interactive: boolean) => {
    if (fields.length && !interactive) {
        throw new CliError('MISSING_INPUT', `Provide ${ fields.join(', ') } for non-interactive deployment.`, {
            fields
        });
    }
    return fields.length > 0;
};

/**
 * 在访问模板前检查工程参数，返回缺失项
 * @param args - 原始部署参数，保留可选项的缺省状态
 * @param install - 已解析的安装策略，省略表示尚未作出选择
 */
const checkDeployInputs = (args: IDeployArguments, install?: boolean) => {
    const missing: string[] = [];
    if (args.name === undefined) {
        missing.push('--name');
    }
    if (args.target === undefined) {
        missing.push('target');
    }
    if (args.template === undefined) {
        missing.push('--template');
    }
    if (install === undefined) {
        missing.push('--install or --no-install');
    }
    if (args.target !== undefined) {
        const valid = validateTarget(args.target);
        if (valid !== true) {
            throw new CliError('INVALID_TARGET', valid, {
                target: args.target
            });
        }
    }
    if (args.name !== undefined && !args.name.trim()) {
        throw new CliError('INVALID_NAME', 'Provide a non-empty project name.');
    }
    return missing;
};

/**
 * 从缓存或配置的仓库解析模板。需要向导时允许先更新已有缓存
 * @param args - 用于定位模板和解析模块的部署参数
 * @param needsInput - 工程名称、模板、目标目录或安装策略是否还需询问
 * @param interactive - 遇到未指定的模块选择时是否可以打开向导
 */
const prepareDeployment = async (args: IDeployArguments, needsInput: boolean, interactive: boolean) => {
    let wizard = needsInput;
    const repo = await selectRepository(args.repo, args.template);
    const cachePath = RepoActions.getRepoPath(repo);
    const cached = fs.existsSync(cachePath) && fs.readdirSync(cachePath).length > 0;
    await RepoActions.prepareRepo(repo, !interactive);
    if (cached && wizard) {
        await promptRepoUpdate(repo);
    }
    const template = await selectTemplate(repo, args.template);
    let project = new ProjectInstaller(repo, template);
    const explicitModules = args.noModules ? [] : args.module;
    if (explicitModules === undefined && project.modules.length && !args.nonInteractive && !wizard) {
        wizard = needsWizard(['--module, --no-modules or --non-interactive'], interactive);
        if (cached) {
            await promptRepoUpdate(repo);
            await TemplateActions.requireTemplate(repo, template);
            project = new ProjectInstaller(repo, template);
        }
    }
    const selection = explicitModules ?? (wizard && project.modules.length ? undefined : project.defaultModules);
    const modules = selection && project.selectModules(selection);
    return {
        project,
        repo,
        template,
        modules,
        wizard
    };
};

/**
 * 解析参数、按需启动向导，并返回生成工程及安装依赖的执行结果
 * @param args - 用户传入的目标、模板、模块、交互模式和安装选项
 * @returns 部署状态及 Git、npm 执行结果，用户取消时返回取消状态
 */
export const deployProject = async (args: IDeployArguments) => {
    const interactive = Boolean(!args.nonInteractive && process.stdin.isTTY && process.stderr.isTTY);
    let install: boolean | undefined;
    if (args.install) {
        install = true;
    } else if (args.noInstall) {
        install = false;
    }
    const missing = checkDeployInputs(args, install);
    const needsInput = needsWizard(missing, interactive);
    if (!interactive) {
        Object.assign(process.env, NON_INTERACTIVE_GIT_ENV);
    }
    const { project, repo, template, modules, wizard } = await prepareDeployment(args, needsInput, interactive);
    const plan = wizard
        ? await promptProjectDeploy(args, project, modules, install)
        : {
            name: args.name!,
            workdir: args.target!,
            modules: modules!,
            install: install!
        };
    if (wizard && !await confirmDeploy(repo, template, plan)) {
        return {
            status: 'cancelled'
        };
    }
    await project.initializeProject(plan);
    if (plan.install) {
        try {
            await project.npmInitialize(plan);
        } catch (error) {
            throw new CliError('INSTALL_FAILED', `Project and Git commit created. Retry npm install in "${ plan.workdir }": ${ (error as Error).message }`, {
                stage: 'install',
                target: plan.workdir
            }, 1);
        }
    }
    return {
        status: 'deployed',
        target: plan.workdir,
        repo,
        template,
        selectedModules: plan.modules,
        git: 'committed',
        install: plan.install ? 'installed' : 'skipped'
    };
};
