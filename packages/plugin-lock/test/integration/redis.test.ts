import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { Redis } from 'ioredis';
import { DistributedLock, DistributedSemaphore, init } from 'nstarter-lock';

const options = {
    acquireAttemptsLimit: 1,
    retryInterval: 0,
    refreshInterval: 0
};

for (const protocol of [2, 3] as const) {
    describe(`Redis RESP${protocol}`, () => {
        let client: Redis;
        let key: string;

        beforeEach(async () => {
            const url = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
            client = new Redis(url, {
                protocol,
                lazyConnect: true,
                retryStrategy: () => null
            });
            key = `nstarter-lock:test:${randomUUID()}`;
            await client.connect();
            init(client);
        });

        afterEach(async () => {
            // 释放本用例创建的键，再关闭连接
            try {
                if (client.status === 'ready') {
                    await client.del(`mutex:${key}`, `semaphore:${key}`, `${key}:locker`);
                }
            } finally {
                client.disconnect();
            }
        });

        it('redis: transfer mutex ownership after release', async () => {
            const first = new DistributedLock(key, {
                ...options,
                locker: 'worker'
            });
            const second = new DistributedLock(key, options);
            await first.acquire();
            assert.equal(await client.get(`mutex:${key}`), first.identifier);
            assert.equal(await client.get(`${key}:locker`), 'worker');
            assert.equal(await second.tryAcquire(), false);
            await first.release();
            assert.equal(await client.get(`${key}:locker`), null);
            assert.equal(await second.tryAcquire(), true);
            assert.equal(await client.get(`mutex:${key}`), second.identifier);
            await second.release();
            assert.equal(await client.exists(`mutex:${key}`), 0);
        });

        it('redis: renew the mutex lease and allow expiry after refresh stops', async (t) => {
            t.mock.timers.enable({
                apis: ['setInterval']
            });
            const interval = t.mock.method(globalThis, 'setInterval');
            const lock = new DistributedLock(key, {
                ...options,
                lockTimeout: 60000,
                refreshInterval: 1000
            });
            const redisKey = `mutex:${key}`;
            await lock.acquire();
            await client.pexpire(redisKey, 10000);
            // 执行注册的续期回调，等待 Lua 返回后读取服务端 TTL
            const [refresh, delay] = interval.mock.calls[0].arguments;
            assert.equal(delay, 1000);
            await refresh();
            assert.ok(await client.pttl(redisKey) > 10000);
            lock.stopRefresh();
            // 将过期时间设为过去，让 Redis 立即执行过期处理
            await client.pexpireat(redisKey, 1);
            assert.equal(await client.exists(redisKey), 0);
            const next = new DistributedLock(key, options);
            assert.equal(await next.tryAcquire(), true);
            await lock.release();
            assert.equal(await client.get(redisKey), next.identifier);
            await next.release();
        });

        it('redis: enforce the semaphore limit and reuse a released slot', async () => {
            const first = new DistributedSemaphore(key, 2, options);
            const second = new DistributedSemaphore(key, 2, options);
            const third = new DistributedSemaphore(key, 2, options);
            await first.acquire();
            assert.equal(await second.tryAcquire(), true);
            await assert.rejects(third.acquire(), /timeout/);
            assert.equal(await client.zcard(`semaphore:${key}`), 2);
            await first.release();
            assert.equal(await third.tryAcquire(), true);
            await second.release();
            await third.release();
            assert.equal(await client.exists(`semaphore:${key}`), 0);
        });
    });
}
