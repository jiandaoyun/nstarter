import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createRabbitMqConnection } from '../create-rabbitmq-connection.js';

it('connector: apply the default port and configured heartbeat', async (t) => {
    const { connector, connect } = createRabbitMqConnection(t);
    await connector.connect();
    const url = new URL(String(connect.mock.calls[0].arguments[0]));
    assert.equal(url.port, '5672');
    assert.equal(url.pathname, '/%2F');
    assert.equal(url.searchParams.get('heartbeat'), '30');
    assert.equal(connector.connection.reconnectTimeInSeconds, 1);
});
