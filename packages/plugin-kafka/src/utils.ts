/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/12/3
 */

import { sleep } from 'nstarter-utils';

export const MAX_RETRY_DELAY_MS = 2_147_483_647;

/**
 * 执行操作，失败后按指数退避重试
 * @param operation - 操作回调，接收从 1 开始的尝试序号和上一次失败原因
 * @param retries - 首次执行后的重试次数，默认为 0
 * @param delayMs - 首次重试前的等待毫秒数，最小为 1，后续间隔翻倍至定时器上限
 * @throws 遇到标记为 bail 的异常时立即抛出，重试耗尽时按错误消息的出现次数选取异常，同次数取最近一次
 */
export const retry = async (
    operation: (attempt: number, previousError?: unknown) => Promise<void>,
    retries = 0,
    delayMs = 1
): Promise<void> => {
    if (retries <= 0) {
        return await operation(1);
    }
    const maxAttempts = Math.ceil(retries) + 1;
    const errorCounts = new Map<string | undefined, number>();
    let highestCount = 0;
    let mainError: unknown;
    let previousError: unknown;
    let delay = Math.max(delayMs, 1);

    for (let attempt = 1; ; attempt++) {
        try {
            return await operation(attempt, previousError);
        } catch (error) {
            const failure = error as {
                bail?: unknown,
                message?: string
            } | null | undefined;
            const shouldBail = Boolean(failure?.bail);
            if (shouldBail) {
                throw error;
            }
            // 按错误消息计数，次数相同时保留最近的异常
            const message = failure?.message;
            const count = (errorCounts.get(message) ?? 0) + 1;
            errorCounts.set(message, count);
            if (count >= highestCount) {
                mainError = error;
                highestCount = count;
            }
            if (attempt >= maxAttempts) {
                throw mainError;
            }
            previousError = error;
        }
        const waitMs = Math.min(Math.round(delay), MAX_RETRY_DELAY_MS);
        await sleep(waitMs);
        delay *= 2;
    }
};
