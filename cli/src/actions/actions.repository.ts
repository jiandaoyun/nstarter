import _ from 'lodash';
import path from 'path';
import fs from 'fs-extra';
import { glob } from 'glob';
import { Logger } from 'nstarter-core';

import { CliError } from '../cli/error.js';
import * as GitActions from './actions.git.js';
import { config } from '../config.js';
import { ALL_REPO_TAG, DEFAULT_REPO, DEFAULT_REPO_TAG } from '../constants.js';
import type { ITemplateConf } from '../cli/index.js';


/**
 * 获取模板仓库地址
 * @param repoTag - 仓库标签
 */
export const getRepoSource = (repoTag = DEFAULT_REPO_TAG): string | null => {
    return config.getConfig().repos[repoTag];
};

/**
 * 获取模板仓库标签
 */
export const listRepoTags = (): string[] => {
    return Object.keys(config.getConfig().repos).filter((tag) => isRepoExisted(tag)).sort();
};

/**
 * 检查模板是否已配置
 * @param repoTag - 仓库标签
 */
export const isRepoExisted = (repoTag: string): boolean => {
    return !_.isEmpty(config.getConfig().repos[repoTag]);
};

/**
 * 获取模板仓库工作目录路径
 * @param repoTag - 仓库标签
 */
export const getRepoPath = (repoTag: string): string => {
    return path.join(config.workDir, `repos/${ repoTag }`);
};


/**
 * 获取指定仓库内模板列表
 * @param repoTag
 */
export const getRepoTemplates = async (repoTag: string) => {
    const repoPath = getRepoPath(repoTag);
    const search = await glob('*/.ns_template/module.conf.yml', {
        cwd: path.join(repoPath, 'templates'),
        dot: true
    });
    const templates: ITemplateConf[] = [];
    for (const file of search.sort()) {
        templates.push({
            repo: repoTag,
            template: path.dirname(path.dirname(file))
        });
    }
    return templates;
};

/**
 * 校验仓库标签已配置，未知标签通过参数错误返回给调用方
 * @param repo - 命令传入或由默认值解析出的仓库标签
 */
export const requireRepo = (repo: string) => {
    if (!listRepoTags().includes(repo)) {
        throw new CliError('UNKNOWN_REPO', `Unknown repository "${ repo }". Run nstarter get templates.`, {
            repo
        });
    }
};

/**
 * 初始化模板工程仓库
 * @param repoTag - 仓库标签，默认值为 default
 * @param nonInteractive - 自动化部署时将无交互要求传递给 Git
 */
export const prepareRepo = async (repoTag = DEFAULT_REPO_TAG, nonInteractive = false) => {
    const repoPath = getRepoPath(repoTag);
    if (fs.pathExistsSync(repoPath) && !_.isEmpty(fs.readdirSync(repoPath))) {
        Logger.debug('Using cached repository');
        return;
    }
    // 使用 git 拉取模板工程到本地工作目录
    Logger.info(`Cloning project template repository into "${ repoPath }"`);
    fs.ensureDirSync(config.workDir);
    // 选择模板
    let repoSrc = getRepoSource(repoTag);
    if (repoSrc) {
        Logger.info(`Using template repository "${ repoTag }"`);
    } else {
        Logger.warn(`Using default template repository "${ DEFAULT_REPO }"`);
        repoSrc = DEFAULT_REPO;
    }
    await GitActions.cloneRepo(repoPath, repoSrc, nonInteractive);
};

/**
 * 更新模板仓库
 * @param repoTag - 仓库标签，默认值为 default
 */
export const updateRepo = async (repoTag = DEFAULT_REPO_TAG) => {
    const repoPath = getRepoPath(repoTag);
    if (!fs.pathExistsSync(repoPath) || _.isEmpty(fs.readdirSync(repoPath))) {
        Logger.warn('Could not find local repository cache, try to initialize.');
        await prepareRepo(repoTag);
        return;
    }
    // 验证是否最新
    const rev = await GitActions.checkRepoVersion(repoPath);
    if (rev) {
        Logger.info(`Repository "${ repoTag }" is up-to-date.`);
        return;
    }
    // 更新 repo
    Logger.info(`Update template repository "${ repoTag }" at "${ repoPath }"`);
    await GitActions.updateRepo(repoPath);
};

/**
 * 删除指定标签模板仓库
 * @param repoTag - 模板仓库标签
 */
export const removeRepo = (repoTag: string) => {
    config.removeRepo(repoTag);
    clearRepoStorage(repoTag);
};

/**
 * 清空模板仓库存储
 * @param repoTag - 模板标签，默认值为 all
 */
export const clearRepoStorage = (repoTag = ALL_REPO_TAG) => {
    if (repoTag === ALL_REPO_TAG) {
        const repoDir = path.join(config.workDir, `repos/`);
        Logger.info(`Cleaning all template repository cache.`);
        fs.emptyDirSync(repoDir);
        return;
    }
    const repoPath = getRepoPath(repoTag);
    if (!fs.pathExistsSync(repoPath)) {
        return;
    }
    Logger.info(`Cleaning local template repository at "${ repoPath }"`);
    fs.emptyDirSync(repoPath);
    fs.rmdirSync(repoPath);
};
