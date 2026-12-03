import { promisify } from 'util';

/**
 * 等待指定的毫秒数
 * @param timeMs - 等待时长，单位为毫秒
 */
export const sleep = async (timeMs: number) => {
    return await promisify(setTimeout)(timeMs);
};
