import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import type { ConsumeMessage } from 'amqplib';
import { BaseContext, ContextProvider } from 'nstarter-core';
import {
    ProducerEvents,
    queueConsumerFactory,
    queueFactory,
    queueProducerFactory,
    startQueueConsumers,
    stopQueueConsumers
} from 'nstarter-rabbitmq';
import { createRabbitMqConnection } from '../create-rabbitmq-connection.js';

const queueOptions = {
    name: 'test',
    maxLength: 100,
    prefetch: 2
};

it('consumer: start and stop a registered consumer', async (t) => {
    const { connector, channel } = createRabbitMqConnection(t);
    const queue = queueFactory(connector.connection, queueOptions);
    const consumer = queueConsumerFactory(queue, {
        run: async () => {}
    });
    assert.equal(consumer.register(), consumer);
    await connector.connect();
    await startQueueConsumers();
    assert.equal(channel.consume.mock.callCount(), 1);
    await stopQueueConsumers();
    assert.deepEqual(channel.cancel.mock.calls[0].arguments, ['worker']);
});

it('consumer: restore message context and acknowledge on the delivering channel', async (t) => {
    ContextProvider.initialize(BaseContext);
    const { connector, channel } = createRabbitMqConnection(t);
    const queue = queueFactory<string>(connector.connection, queueOptions);
    let received: string | undefined;
    let traceId: string | undefined;
    const consumer = queueConsumerFactory(queue, {
        run: async (message) => {
            traceId = ContextProvider.getContext()?.traceId;
            received = message.content;
        }
    });
    await connector.connect();
    await consumer.start();
    const [name, deliver, options] = channel.consume.mock.calls[0].arguments;
    assert.equal(name, queueOptions.name);
    assert.deepEqual(options, {
        noAck: false
    });
    const acknowledged = new Promise<void>((resolve) => {
        channel.ack.mock.mockImplementationOnce(() => resolve());
    });
    const payload = {
        wrapped: true,
        _content: 'message',
        _context: {
            traceId: 'test-trace'
        }
    };
    const content = Buffer.from(JSON.stringify(payload));
    deliver({
        content,
        fields: {
            deliveryTag: 1
        },
        properties: {}
    } as ConsumeMessage);
    await acknowledged;
    assert.equal(received, 'message');
    assert.equal(traceId, 'test-trace');
    const [message, multiple] = channel.ack.mock.calls[0].arguments;
    assert.equal(message.fields.deliveryTag, 1);
    assert.equal(multiple, false);
});

it('producer: bind the queue before setup completes', async (t) => {
    const { connector, channel } = createRabbitMqConnection(t);
    const queue = queueFactory(connector.connection, queueOptions);
    const producer = queueProducerFactory(queue);
    await connector.connect();
    await producer.setup();
    assert.deepEqual(channel.prefetch.mock.calls[0].arguments, [2]);
    assert.deepEqual(channel.bindQueue.mock.calls[0].arguments, ['test', 'test', '']);
});

it('producer: serialize and confirm a published message', async (t) => {
    const { connector, channel } = createRabbitMqConnection(t);
    const queue = queueFactory<string>(connector.connection, queueOptions);
    const producer = queueProducerFactory(queue);
    const published = t.mock.fn();
    producer.on(ProducerEvents.publish, published);
    await connector.connect();
    await producer.setup();
    await producer.publish('message');
    assert.equal(published.mock.calls[0].arguments[0], 'message');
    const [exchange, routingKey, body, options] = channel.publish.mock.calls[0].arguments;
    assert.equal(exchange, queueOptions.name);
    assert.equal(routingKey, '');
    assert.equal(JSON.parse(body.toString()), 'message');
    assert.ok(Number.isSafeInteger(options.headers?.['x-publish-time']));
});

it('producer: double the retry delay and report the most frequent failure', async (t) => {
    const { connector } = createRabbitMqConnection(t);
    const queue = queueFactory<string>(connector.connection, queueOptions);
    const producer = queueProducerFactory(queue, {
        pushRetryTimes: 3,
        pushRetryDelay: 10
    });
    const repeated = new Error('broker busy');
    const publish = t.mock.method(queue, 'publish', async () => {
        throw new Error('disconnected');
    });
    publish.mock.mockImplementationOnce(async () => {
        throw new Error('broker busy');
    }, 0);
    publish.mock.mockImplementationOnce(async () => {
        throw repeated;
    }, 1);
    t.mock.timers.enable({
        apis: ['setTimeout']
    });

    const result = assert.rejects(producer.publish('message'), (error) => error === repeated);
    await setImmediate();
    t.mock.timers.tick(9);
    await setImmediate();
    assert.equal(publish.mock.callCount(), 1);
    t.mock.timers.tick(1);
    await setImmediate();
    assert.equal(publish.mock.callCount(), 2);
    t.mock.timers.tick(19);
    await setImmediate();
    assert.equal(publish.mock.callCount(), 2);
    t.mock.timers.tick(1);
    await result;
    assert.equal(publish.mock.callCount(), 3);
});

it('producer: stop immediately for a failure marked with bail', async (t) => {
    const { connector } = createRabbitMqConnection(t);
    const queue = queueFactory<string>(connector.connection, queueOptions);
    const producer = queueProducerFactory(queue, {
        pushRetryTimes: 3,
        pushRetryDelay: 0
    });
    const error = Object.assign(new Error('invalid message'), {
        bail: true
    });
    const publish = t.mock.method(queue, 'publish', async () => {
        throw error;
    });
    await assert.rejects(producer.publish('message'), (reason) => reason === error);
    assert.equal(publish.mock.callCount(), 1);
});
