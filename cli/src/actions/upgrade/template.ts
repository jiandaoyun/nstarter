import fs from 'node:fs';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { getRepoPath, getRepoSource } from '../../repository.js';

import type { ITemplateReference } from './types.js';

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
export const templateReference = async (repo: string, template: string) => {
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
