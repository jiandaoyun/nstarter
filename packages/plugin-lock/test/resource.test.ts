import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Redis } from 'ioredis';
import { DistributedLock, DistributedSemaphore, init, type ILockOptions } from 'nstarter-lock';
import { TimeoutError } from 'redis-semaphore';

const resources = {
    mutex: (options: ILockOptions) => new DistributedLock('job', options),
    semaphore: (options: ILockOptions) => new DistributedSemaphore('job', 2, options)
};

for (const [domain, createResource] of Object.entries(resources)) {
    for (const method of ['acquire', 'tryAcquire'] as const) {
        it(`${domain}: store owner on ${method} and remove it on release`, async (t) => {
            const client = new Redis({
                lazyConnect: true
            });
            init(client);
            const set = t.mock.method(client, 'set', async () => 'OK');
            t.mock.method(client, 'evalsha', async () => 1);
            t.mock.method(client, 'zrem', async () => 1);
            const del = t.mock.method(client, 'del', async () => 1);
            const resource = createResource({
                locker: 'worker',
                refreshInterval: 0
            });
            const result = await resource[method]();
            if (method === 'tryAcquire') {
                assert.equal(result, true);
            }
            assert.equal(resource.isAcquired, true);
            assert.deepEqual(set.mock.calls.at(-1)?.arguments, ['job:locker', 'worker', 'EX', 86400]);
            await resource.release();
            assert.equal(resource.isAcquired, false);
            assert.deepEqual(del.mock.calls[0].arguments, ['job:locker']);
        });
    }

    it(`${domain}: reject contention with the current owner`, async (t) => {
        const client = new Redis({
            lazyConnect: true
        });
        init(client);
        t.mock.method(client, 'set', async () => null);
        t.mock.method(client, 'evalsha', async () => 0);
        t.mock.method(client, 'get', async () => 'first-worker');
        const resource = createResource({
            acquireAttemptsLimit: 1,
            retryInterval: 0
        });
        assert.equal(await resource.tryAcquire(), false);
        await assert.rejects(resource.acquire(), {
            constructor: TimeoutError,
            message: /locker: first-worker/
        });
    });
}
