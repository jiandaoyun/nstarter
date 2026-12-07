import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { Cluster, Redis } from 'ioredis';
import { DistributedLock, DistributedSemaphore, init } from 'nstarter-lock';
import { LostLockError, TimeoutError } from 'redis-semaphore';

for (const ErrorType of [TimeoutError, LostLockError, TypeError]) {
    it(`mutex: preserve ${ErrorType.name} and include the current owner`, async (t) => {
        const client = new Redis({
            lazyConnect: true
        });
        init(client);
        t.mock.method(client, 'set', async () => {
            throw new ErrorType('acquire failed');
        });
        t.mock.method(client, 'get', async () => 'worker');
        const lock = new DistributedLock('job');
        await assert.rejects(lock.acquire(), {
            constructor: ErrorType,
            message: 'acquire failed (locker: worker)'
        });
    });
}

it('mutex: refresh while held and stop when requested', async (t) => {
    const client = new Redis({
        lazyConnect: true
    });
    init(client);
    t.mock.method(client, 'set', async () => 'OK');
    const refresh = t.mock.method(client, 'evalsha', async () => 1);
    t.mock.timers.enable({
        apis: ['setInterval']
    });
    const lock = new DistributedLock('job', {
        refreshInterval: 100
    });
    await lock.acquire();
    t.mock.timers.tick(100);
    await setImmediate();
    assert.equal(refresh.mock.callCount(), 1);
    lock.stopRefresh();
    t.mock.timers.tick(100);
    assert.equal(refresh.mock.callCount(), 1);
});

it('cluster: use primary nodes for mutex and semaphore', (t) => {
    const cluster = new Cluster([], {
        lazyConnect: true
    });
    t.after(() => cluster.disconnect());
    const nodes = t.mock.method(cluster, 'nodes', () => []);
    init(cluster);
    new DistributedLock('job');
    new DistributedSemaphore('slots', 2);
    assert.deepEqual(nodes.mock.calls.map(call => call.arguments), [['master'], ['master']]);
});
