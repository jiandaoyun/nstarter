import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { Schema } from 'mongoose';
import { MongodbConnector } from 'nstarter-mongodb';

it('connector: stable API', async (t) => {
    const connector = new MongodbConnector({
        db: 'sample', servers: [{ host: 'localhost', port: 27017 }],
        useStableAPI: true, replicaSet: 'rs0', retryWrites: false
    });
    const { connection } = connector;
    t.after(() => connection.destroy());
    const open = t.mock.method(connection, 'openUri', async () => connection);
    await connector.connect();
    const [uri, options] = open.mock.calls[0].arguments;
    assert.equal(uri, 'mongodb://localhost:27017/sample?replicaSet=rs0');
    assert.deepEqual(options?.serverApi, { version: '1', strict: false, deprecationErrors: false });
    assert.equal(options?.retryWrites, false);
});

it('connector: default API', async (t) => {
    const connector = new MongodbConnector({ db: 'sample', servers: [{ host: 'localhost' }], srv: true });
    t.after(() => connector.connection.destroy());
    const open = t.mock.method(connector.connection, 'openUri', async () => connector.connection);
    await connector.connect();
    const [uri, options] = open.mock.calls[0].arguments;
    assert.equal(uri, 'mongodb+srv://localhost/sample');
    assert.equal(options?.serverApi, undefined);
});

it('model: async context', async (t) => {
    const { connection } = new MongodbConnector({ db: 'sample', servers: [{ host: 'localhost' }] });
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
