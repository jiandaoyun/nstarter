import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Redis } from 'ioredis';
import { init, LockerInfoHelper } from 'nstarter-lock';

it('locker info: expose keys and optional owner', () => {
    const info = new LockerInfoHelper('job', 'worker');
    assert.equal(info.resourceKey, 'job');
    assert.equal(info.lockerInfoKey, 'job:locker');
    assert.equal(info.locker, 'worker');
    assert.equal(new LockerInfoHelper('job').locker, undefined);
});

it('locker info: store owner with a 24-hour expiry', async (t) => {
    const client = new Redis({
        lazyConnect: true
    });
    init(client);
    const set = t.mock.method(client, 'set', async () => 'OK');
    const info = new LockerInfoHelper('job');
    await info.setLockerInfo('worker');
    assert.deepEqual(set.mock.calls[0].arguments, ['job:locker', 'worker', 'EX', 86400]);
});

it('locker info: read and delete the owner key', async (t) => {
    const client = new Redis({
        lazyConnect: true
    });
    init(client);
    const get = t.mock.method(client, 'get', async () => 'worker');
    const del = t.mock.method(client, 'del', async () => 1);
    const info = new LockerInfoHelper('job');
    assert.equal(await info.getLockerInfo(), 'worker');
    assert.deepEqual(get.mock.calls[0].arguments, ['job:locker']);
    await info.deleteLockerInfo();
    assert.deepEqual(del.mock.calls[0].arguments, ['job:locker']);
});
