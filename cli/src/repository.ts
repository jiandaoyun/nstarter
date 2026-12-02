import path from 'node:path';
import _ from 'lodash';
import { CliError } from './cli/error.js';
import { config } from './config.js';
import { DEFAULT_REPO_TAG } from './constants.js';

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
 * 获取模板路径
 * @param repoTag - 仓库标签
 * @param tplTag - 模板标签
 */
export const getTemplatePath = (repoTag: string, tplTag: string) => {
    const repoPath = getRepoPath(repoTag);
    return path.join(repoPath, 'templates', tplTag);
};
