import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Cluster, Redis } from 'ioredis';
import { RedisConnector } from 'nstarter-redis';

it('connector: standalone', async (t) => {
    const connector = new RedisConnector({ lazyConnect: true });
    t.after(() => connector.disconnect());
    const client = connector.getClient();
    assert.ok(client instanceof Redis);
    assert.equal(client.options.protocol, 2);
    assert.equal(connector.isReady(), false);
    const connect = t.mock.method(client, 'connect', async () => {});
    await connector.connect();
    assert.equal(connect.mock.callCount(), 1);
    const ready = t.mock.fn();
    connector.on('ready', ready);
    client.emit('ready');
    assert.equal(ready.mock.callCount(), 1);
    connector.loadLuaScripts([{
        name: 'echoKey',
        numberOfKeys: 1,
        lua: 'return KEYS[1]'
    }]);
    assert.equal(typeof Reflect.get(client, 'echoKey'), 'function');
});

it('connector: sentinel', (t) => {
    const sentinels = [{
        host: 'localhost',
        port: 26379
    }];
    const connector = new RedisConnector({
        name: 'primary',
        sentinels,
        lazyConnect: true,
        protocol: 3
    });
    t.after(() => connector.disconnect());
    const client = connector.getClient();
    assert.deepEqual(client.options.sentinels, sentinels);
    assert.equal(client.options.name, 'primary');
    assert.equal(client.options.protocol, 3);
    const error = new Error('offline');
    const listener = t.mock.fn();
    connector.on('error', listener);
    client.emit('error', error);
    assert.deepEqual(listener.mock.calls[0].arguments, [error]);
});

it('connector: cluster', (t) => {
    const connector = new RedisConnector({
        isCluster: true,
        lazyConnect: true,
        protocol: 3
    });
    t.after(() => connector.disconnect());
    const client: unknown = connector.getClient();
    assert.ok(client instanceof Cluster);
    assert.equal(client.status, 'wait');
    assert.equal(client.options.redisOptions?.protocol, 3);
    const error = new Error('node offline');
    const listener = t.mock.fn();
    connector.on('error', listener);
    client.emit('node error', error);
    assert.deepEqual(listener.mock.calls[0].arguments, [error]);
});
