import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { Logger } from 'nstarter-core';
import mongoose, { Schema } from 'mongoose';
import { MongodbConnector } from 'nstarter-mongodb';

it('connector: stable API', async (t) => {
    const connector = new MongodbConnector({
        db: 'sample',
        servers: [{
            host: 'localhost',
            port: 27017
        }],
        useStableAPI: true,
        replicaSet: 'rs0',
        retryWrites: false
    });
    const { connection } = connector;
    t.after(() => connection.destroy());
    const open = t.mock.method(connection, 'openUri', async () => connection);
    await connector.connect();
    const [uri, options] = open.mock.calls[0].arguments;
    assert.equal(uri, 'mongodb://localhost:27017/sample?replicaSet=rs0');
    assert.deepEqual(options?.serverApi, {
        version: '1',
        strict: false,
        deprecationErrors: false
    });
    assert.equal(options?.retryWrites, false);
});

it('connector: default API', async (t) => {
    const connector = new MongodbConnector({
        db: 'sample',
        servers: [{ host: 'localhost' }],
        srv: true
    });
    t.after(() => connector.connection.destroy());
    const open = t.mock.method(connector.connection, 'openUri', async () => connector.connection);
    await connector.connect();
    const [uri, options] = open.mock.calls[0].arguments;
    assert.equal(uri, 'mongodb+srv://localhost/sample');
    assert.equal(options?.serverApi, undefined);
});

it('model: async context', async (t) => {
    const { connection } = new MongodbConnector({
        db: 'sample',
        servers: [{ host: 'localhost' }]
    });
    t.after(() => connection.destroy());
    const context = new AsyncLocalStorage<string>();
    const schema = new Schema({ requestId: String });
    schema.post('findOne', function(doc) {
        assert.equal(doc?.requestId, context.getStore());
    });
    const Model = connection.model('Context', schema);
    t.mock.method(Model.collection, 'findOne', async (filter: { requestId: string }) => {
        await setImmediate();
        return { requestId: filter.requestId };
    });
    await Promise.all(['first', 'second'].map(requestId => context.run(requestId, async () => {
        const doc = await Model.findOne({ requestId });
        assert.equal(doc?.requestId, requestId);
        assert.equal(context.getStore(), requestId);
    })));
});

it('connector: startup grace', async (t) => {
    const connector = new MongodbConnector({
        db: 'sample',
        servers: [{ host: 'localhost' }],
        startupGraceMs: 100
    });
    t.after(() => connector.connection.destroy());
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let elapsed = 0;
    t.mock.method(performance, 'now', () => elapsed);
    const log = t.mock.method(Logger, 'error', () => {});
    const events: string[] = [];
    const timeout = t.mock.fn();
    connector.on('timeout', timeout);
    for (const name of ['retry', 'timeout', 'recovered'] as const) {
        connector.on(name, () => events.push(name));
    }
    const tcp = Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' });
    const selection = Object.assign(new mongoose.Error.MongooseServerSelectionError('selection failed'), {
        cause: { servers: new Map([['localhost', { error: new Error('socket', { cause: tcp }) }]]) }
    });
    let attempts = 0;
    t.mock.method(connector.connection, 'openUri', async () => {
        if (++attempts <= 3) {
            throw selection;
        }
        return connector.connection;
    });
    const pending = connector.connect();
    assert.equal(connector.connect(), pending);
    for (let i = 0; i < 3; i++) {
        await setImmediate();
        elapsed += 100;
        t.mock.timers.runAll();
    }
    await pending;
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [
        ['Mongodb mongodb connection failed, retrying...', { error: selection }]
    ]);
    assert.deepEqual(events, ['retry', 'timeout', 'retry', 'recovered']);
    assert.deepEqual(timeout.mock.calls[0].arguments[0], {
        connectionName: '',
        attempt: 2,
        elapsedMs: 100,
        error: selection
    });
});

for (const [name, startupGraceMs, failure] of [
    ['default retry', 0, Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })],
    ['authentication', 100, Object.assign(new Error('authentication failed'), { code: 18 })],
    ['TLS', 100, new Error('selection', { cause: Object.assign(new Error('certificate'), { code: 'CERT_HAS_EXPIRED' }) })]
] as const) {
    it('connector: ' + name, async (t) => {
        const connector = new MongodbConnector({
            db: 'sample',
            servers: [{ host: 'localhost' }],
            startupGraceMs
        });
        t.after(() => connector.connection.destroy());
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const log = t.mock.method(Logger, 'error', () => {});
        const onFailure = t.mock.fn();
        connector.on('failure', onFailure);
        const open = t.mock.method(connector.connection, 'openUri', async () => connector.connection);
        open.mock.mockImplementationOnce(async () => {
            throw failure;
        });
        const pending = connector.connect();
        await setImmediate();
        assert.deepEqual(log.mock.calls[0].arguments, ['Mongodb mongodb connection failed, retrying...', { error: failure }]);
        assert.equal(onFailure.mock.calls[0].arguments[0].error, failure);
        t.mock.timers.runAll();
        await pending;
    });
}

it('connector: runtime connection events', async (t) => {
    const connector = new MongodbConnector({
        db: 'sample',
        servers: [{ host: 'localhost' }]
    }, 'sample');
    const { connection } = connector;
    t.after(() => connection.destroy());
    const log = t.mock.method(Logger, 'error', () => {});
    const events: string[] = [];
    for (const name of ['disconnected', 'reconnected'] as const) {
        connector.on(name, ({ connectionName }) => events.push(name + ':' + connectionName));
    }
    for (const event of ['disconnected', 'connected', 'disconnected', 'connected', 'reconnected', 'disconnecting', 'disconnected']) {
        connection.emit(event);
    }
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [['Mongodb:sample mongodb server disconnected']]);
    assert.deepEqual(events, ['disconnected:sample', 'reconnected:sample']);
});
