import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ConsumerEvents, CustomProps, RetryMethod } from 'nstarter-rabbitmq';
import { createConsumerDelivery } from '../create-consumer-delivery.js';

it('republish: preserve headers and record the retry before acknowledging', async (t) => {
    const run = t.mock.fn(async () => {});
    run.mock.mockImplementationOnce(async () => {
        throw new Error('temporary failure');
    });
    const { deliver, publish, ack } = await createConsumerDelivery(t, {
        retryMethod: RetryMethod.republish,
        retryTimes: 2,
        retryDelay: 0,
        run
    });
    const message = await deliver({
        [CustomProps.publishTime]: 123
    });
    const [content, , options] = publish.mock.calls[0].arguments;
    assert.equal(content, message.content);
    const headers = options?.headers;
    assert.ok(headers);
    assert.equal(headers[CustomProps.publishTime], 123);
    assert.equal(headers[CustomProps.retryTimes], 1);
    assert.ok(Number.isSafeInteger(headers[CustomProps.republishTime]));
    await deliver(headers);
    assert.equal(run.mock.callCount(), 2);
    assert.equal(publish.mock.callCount(), 1);
    assert.equal(ack.mock.callCount(), 2);
});

it('republish: report a failed redelivery at the retry limit', async (t) => {
    const error = new Error('run failed');
    const { consumer, deliver, publish, ack } = await createConsumerDelivery(t, {
        retryMethod: RetryMethod.republish,
        retryTimes: 2,
        retryDelay: 0,
        run: async () => {
            throw error;
        }
    });
    const failed = t.mock.fn();
    consumer.on(ConsumerEvents.error, failed);
    await deliver();
    const [, , options] = publish.mock.calls[0].arguments;
    assert.ok(options?.headers);
    const message = await deliver(options.headers);
    assert.deepEqual(failed.mock.calls[0].arguments, [error, message]);
    assert.equal(publish.mock.callCount(), 1);
    assert.equal(ack.mock.callCount(), 2);
});
