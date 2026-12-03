import { EventEmitter } from 'node:events';
import type { TestContext } from 'node:test';
import amqp from 'amqplib';
import { AmqpConnector } from 'nstarter-rabbitmq';

/**
 * 在 AMQP 连接边界模拟 broker，保留连接管理器的建连、重连和关闭逻辑
 * @param t - 当前用例，用于恢复模拟并关闭连接
 */
export function createRabbitMqConnection(t: TestContext) {
    const channel = Object.assign(new EventEmitter(), {
        assertQueue: t.mock.fn(async (queue: string) => ({
            queue
        })),
        assertExchange: t.mock.fn(async (exchange: string) => ({
            exchange
        })),
        bindQueue: t.mock.fn(),
        prefetch: t.mock.fn(),
        consume: t.mock.fn(async (_queue: string, _handle: (message: amqp.ConsumeMessage) => void, _options: amqp.Options.Consume) => ({
            consumerTag: 'worker'
        })),
        cancel: t.mock.fn(),
        ack: t.mock.fn((_message: amqp.Message, _multiple: boolean): void => {}),
        publish: t.mock.fn((
            _exchange: string,
            _routingKey: string,
            _body: Buffer,
            _options: amqp.Options.Publish,
            confirm: () => void
        ) => {
            queueMicrotask(confirm);
            return true;
        }),
        close: t.mock.fn()
    });
    const socket = Object.assign(new EventEmitter(), {
        createConfirmChannel: t.mock.fn(async () => channel),
        close: t.mock.fn(async () => {})
    });
    const connect = t.mock.method(amqp, 'connect', async () => socket);
    const connector = new AmqpConnector({
        protocol: 'amqp',
        user: 'guest',
        password: 'guest',
        brokers: [{
            host: 'localhost'
        }],
        heartbeatInterval: 30,
        reconnectInterval: 1
    });
    t.after(() => connector.connection.close());
    return {
        connector,
        connect,
        channel
    };
}
