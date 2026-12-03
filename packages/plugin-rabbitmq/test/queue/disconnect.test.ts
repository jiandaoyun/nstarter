import assert from 'node:assert/strict';
import { once } from 'node:events';
import { it } from 'node:test';
import { queueFactory } from 'nstarter-rabbitmq';
import { createRabbitMqConnection } from '../create-rabbitmq-connection.js';

it('connector: propagate broker authentication errors', async (t) => {
    const { connector, connect } = createRabbitMqConnection(t);
    const error = new Error('ACCESS-REFUSED');
    connect.mock.mockImplementation(async () => {
        throw error;
    });
    await assert.rejects(connector.connect(), error);
    assert.equal(connector.connection.isConnected(), false);
});

it('connector: restore queue bindings after reconnecting', async (t) => {
    const { connector, connect, channel } = createRabbitMqConnection(t);
    const manager = connector.connection;
    const queue = queueFactory(manager, {
        name: 'test',
        maxLength: 0,
        prefetch: 0
    });
    await connector.connect();
    await queue.waitForSetup();
    const reconnected = once(manager, 'connect');
    manager.reconnect();
    await reconnected;
    await queue.waitForSetup();
    assert.equal(connect.mock.callCount(), 2);
    assert.equal(channel.bindQueue.mock.callCount(), 2);
    await manager.close();
    assert.equal(manager.isConnected(), false);
});
