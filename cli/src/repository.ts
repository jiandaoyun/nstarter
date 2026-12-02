import fs from 'node:fs';
import path from 'node:path';
import _ from 'lodash';
import { simpleGit } from 'simple-git';
import { CliError } from './cli/error.js';
import { config } from './config.js';
import { DEFAULT_REPO_TAG } from './constants.js';
import type { ITemplateReference } from './types.js';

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

/**
 * 去除远程 URL 的身份信息、查询参数及片段，保留本地仓库路径
 * @param source - 缓存的 origin 或配置的克隆地址
 */
const redactSource = (source: string) => {
    if (/^[a-z][\w+.-]*:\/\//i.test(source)) {
        const url = new URL(source);
        url.username = '';
        url.password = '';
        url.search = '';
        url.hash = '';
        return url.toString();
    }
    return source.replace(/^[^/\\]+@([^:/\\]+):/, '$1:').split(/[?#]/)[0];
};

/**
 * 获取缓存模板的上游引用，只有干净且已跟踪的模板才附带提交号
 * @param repo - 已校验的本地仓库标签
 * @param template - 仓库 templates 目录内的模板名
 */
export const getTemplateReference = async (repo: string, template: string): Promise<ITemplateReference> => {
    const root = getRepoPath(repo);
    const reference: ITemplateReference = {
        source: redactSource(getRepoSource(repo) ?? ''),
        path: `templates/${ template }`
    };
    if (fs.existsSync(path.join(root, '.git'))) {
        const git = simpleGit(root);
        // 缓存可能来自此前配置的地址，以实际克隆来源定位上游
        const origin = await git.getConfig('remote.origin.url');
        if (origin.value) {
            reference.source = redactSource(origin.value);
        }
        // 只检查所选模板，其他模板的工作区改动不会影响本次引用
        const changed = await git.raw([
            'status',
            '--porcelain',
            '--untracked-files=all',
            '--',
            reference.path
        ]);
        if (changed.trim()) {
            reference.warning = 'The cached template has uncommitted changes.';
            return reference;
        }
        // 忽略规则可能让未跟踪的清单看似干净，确认受 Git 管理后再给出提交号
        const tracked = await git.raw([
            'ls-files',
            '--',
            reference.path + '/package.json'
        ]);
        if (tracked.trim()) {
            reference.revision = (await git.revparse(['HEAD'])).trim();
            return reference;
        }
    }
    reference.warning = 'No Git revision is available for the cached template.';
    return reference;
};
