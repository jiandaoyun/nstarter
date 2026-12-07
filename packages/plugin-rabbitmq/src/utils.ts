import { setTimeout } from 'node:timers/promises';

/**
 * 等待指定的毫秒数
 * @param timeMs - 等待时长，单位为毫秒
 */
export const sleep = async (timeMs: number) => {
    return await setTimeout(timeMs);
};

/**
 * 执行队列操作，失败后按指数退避重试
 * @param operation - 队列操作，接收从 1 开始的尝试序号和上一次失败原因
 * @param retries - 首次执行后的重试次数，默认为 0
 * @param delayMs - 首次重试前的等待毫秒数，最小为 1，后续间隔逐次翻倍
 * @throws 重试耗尽时抛出出现次数最多的错误消息对应的最近一次异常
 */
export async function retry(
    operation: (attempt: number, previousError?: unknown) => Promise<void>,
    retries = 0,
    delayMs = 1
): Promise<void> {
    if (!retries) {
        return await operation(1);
    }
    const maxAttempts = Math.ceil(retries) + 1;
    const counts = new Map<string | undefined, number>();
    let highestCount = 0;
    let mainError: unknown;
    let previousError: unknown;
    let delay = Math.max(delayMs, 1);

    for (let attempt = 1; ; attempt++) {
        try {
            return await operation(attempt, previousError);
        } catch (error) {
            const failure = error as {
                bail?: boolean,
                message?: string
            } | null;
            if (failure?.bail) {
                throw error;
            }
            // 依错误消息计数，次数相同时保留最近的异常
            const message = failure?.message;
            const count = (counts.get(message) ?? 0) + 1;
            counts.set(message, count);
            if (count >= highestCount) {
                mainError = error;
                highestCount = count;
            }
            if (attempt >= maxAttempts) {
                throw mainError;
            }
            previousError = error;
        }
        const waitMs = Math.round(delay);
        await sleep(waitMs);
        delay *= 2;
    }
}
