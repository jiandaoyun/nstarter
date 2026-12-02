import { RepoActions } from '../actions/index.js';
import { prompt } from './prompt.js';

/**
 * 进入部署向导时询问是否同步已有仓库缓存
 * @param repo - 需要检查更新的本地仓库标签
 */
export const promptRepoUpdate = async (repo: string) => {
    const { update } = await prompt<{ update: boolean }>([{
        type: 'confirm',
        name: 'update',
        message: 'Update repository cache now?',
        default: false
    }]);
    if (update) {
        await RepoActions.updateRepo(repo);
    }
};
