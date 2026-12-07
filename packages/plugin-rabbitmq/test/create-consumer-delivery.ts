import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Channel } from 'amqp-connection-manager';
import {
    queueConsumerFactory,
    queueFactory,
    type IConsumerConfig,
    type IQueueMessage,
    type IProduceHeaders
} from 'nstarter-rabbitmq';
import { createRabbitMqConnection } from './create-rabbitmq-connection.js';

/**
 * 捕获消费者订阅回调，以便等待单条消息处理和确认完成
 * @param t - 当前用例，用于恢复队列边界的模拟
 * @param options - 消费者的处理方法和重试配置
 */
export async function createConsumerDelivery(t: TestContext, options: IConsumerConfig<number>) {
    const { connector } = createRabbitMqConnection(t);
    const queue = queueFactory<number>(connector.connection, {
        name: 'test',
        maxLength: 100,
        prefetch: 1
    });
    const subscribe = t.mock.method(queue, 'subscribe', async () => {});
    const publish = t.mock.method(queue, 'publish', async () => true);
    const ack = t.mock.fn();
    const consumer = queueConsumerFactory(queue, options);
    await consumer.start();
    const [handle] = subscribe.mock.calls[0].arguments;

    /**
     * 向订阅回调投递消息并等待其异步处理结束
     * @param headers - 收到的消息头，默认模拟首次投递的空消息头
     */
    async function deliver(headers: IProduceHeaders = {}) {
        assert.ok(handle);
        const message = {
            content: 42,
            properties: {
                headers
            }
        } as IQueueMessage<number>;
        const channel = {
            ack
        } as unknown as Channel;
        await handle(channel, message);
        return message;
    }

    return {
        consumer,
        publish,
        ack,
        deliver
    };
}
