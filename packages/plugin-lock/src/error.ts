/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Kodomo
 * @date 2025/6/20
 */

/**
 * 创建带锁标识的同类型错误
 * @param err - 原始错误
 * @param options - 可选的锁信息，缺少锁标识时使用 unknown
 * @returns 包含锁标识的新错误
 */
export function getNsError(err: Error, options?: {
    locker?: string | null
}): Error {
    const LockError = err.constructor as ErrorConstructor;
    const locker = options?.locker || 'unknown';
    return new LockError(`${ err.message } (locker: ${ locker })`);
}
