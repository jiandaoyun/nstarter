import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ConsumerEvents, RetryMethod } from 'nstarter-rabbitmq';
import { createConsumerDelivery } from '../create-consumer-delivery.js';

it('retry: acknowledge a delivery after the second attempt succeeds', async (t) => {
    const error = new Error('temporary failure');
    const run = t.mock.fn(async () => {});
    run.mock.mockImplementationOnce(async () => {
        throw error;
    });
    const { consumer, deliver, ack } = await createConsumerDelivery(t, {
        retryTimes: 2,
        retryDelay: 0,
        run
    });
    const finish = t.mock.fn();
    const retried = t.mock.fn();
    consumer.on(ConsumerEvents.finish, finish);
    consumer.on(ConsumerEvents.retry, retried);
    const message = await deliver();
    assert.equal(run.mock.callCount(), 2);
    assert.equal(retried.mock.callCount(), 1);
    assert.deepEqual(retried.mock.calls[0].arguments, [error, message, 2]);
    assert.equal(finish.mock.calls[0].arguments[0], message);
    assert.deepEqual(ack.mock.calls[0].arguments, [message, false]);
});

it('retry: report the error when attempts are exhausted', async (t) => {
    const error = new Error('run failed');
    const run = t.mock.fn(async () => {
        throw error;
    });
    const { consumer, deliver, ack } = await createConsumerDelivery(t, {
        retryTimes: 2,
        retryDelay: 0,
        run
    });
    const failed = t.mock.fn();
    consumer.on(ConsumerEvents.error, failed);
    const message = await deliver();
    assert.equal(run.mock.callCount(), 2);
    assert.deepEqual(failed.mock.calls[0].arguments, [error, message]);
    assert.equal(ack.mock.callCount(), 1);
});

it('retry: acknowledge the delivery even without an error listener', async (t) => {
    const error = new Error('unhandled failure');
    const { deliver, ack } = await createConsumerDelivery(t, {
        retryTimes: 2,
        retryDelay: 0,
        run: async () => {
            throw error;
        }
    });
    await assert.rejects(deliver(), error);
    assert.equal(ack.mock.callCount(), 1);
});

it('retry: run once when retries are disabled', async (t) => {
    const error = new Error('run failed');
    const run = t.mock.fn(async () => {
        throw error;
    });
    const { consumer, deliver } = await createConsumerDelivery(t, {
        retryMethod: RetryMethod.none,
        run
    });
    const failed = t.mock.fn();
    consumer.on(ConsumerEvents.error, failed);
    const message = await deliver();
    assert.equal(run.mock.callCount(), 1);
    assert.deepEqual(failed.mock.calls[0].arguments, [error, message]);
});
