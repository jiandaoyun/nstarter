import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import ConfluentKafka from '@confluentinc/kafka-javascript';
import type { KafkaJS } from '@confluentinc/kafka-javascript';
import {
    KafkaConnector,
    KafkaProducer,
    ProducerEvents,
    kafkaConnectorFactory,
    topicProducerFactory
} from 'nstarter-kafka';

const brokers = [{
    host: 'localhost'
}];

// 验证 import 和 require 共享同一个 CommonJS 入口
it('entry: share constructors between import and require', () => {
    const require = createRequire(import.meta.url);
    const commonJs = require('nstarter-kafka');
    assert.equal(commonJs.KafkaConnector, KafkaConnector);
    assert.equal(commonJs.KafkaProducer, KafkaProducer);
});

// 验证连接器拒绝空 broker 列表
it('connector: reject an empty broker list', () => {
    assert.throws(() => kafkaConnectorFactory({
        brokers: []
    }), /At least one Kafka broker/);
});

// 验证生产者复用连接，并发送编码后的消息和投递时间
it('producer: reuse the connection and send the encoded record', async (t) => {
    const kafka = new ConfluentKafka.KafkaJS.Kafka({});
    const client = kafka.producer();
    const connect = t.mock.method(client, 'connect', async () => {});
    const disconnect = t.mock.method(client, 'disconnect', async () => {});
    const send = t.mock.method(client, 'send', async (_record: KafkaJS.ProducerRecord) => []);
    t.mock.method(ConfluentKafka.KafkaJS.Kafka.prototype, 'producer', () => client);

    const connector = kafkaConnectorFactory({
        brokers
    });
    const options = {
        topic: {
            name: 'events'
        },
        key: 'default'
    };
    const first = topicProducerFactory(connector, options);
    const second = topicProducerFactory(connector, options);
    const published = t.mock.fn();
    second.on(ProducerEvents.publish, published);
    try {
        await Promise.all([first.setup(), second.setup()]);
        // 固定投递时间，校验发送到 Kafka 的重投计时 header
        const publishTime = 1_800_000_000_000;
        t.mock.method(Date, 'now', () => publishTime);
        await second.publish('hello', {
            partition: 0
        });
        assert.equal(connect.mock.callCount(), 1);
        assert.equal(published.mock.callCount(), 1);
        assert.deepEqual(send.mock.calls[0].arguments[0], {
            topic: 'events',
            messages: [{
                key: 'default',
                headers: {
                    'x-publish-time': publishTime.toString()
                },
                partition: 0,
                value: Buffer.from('hello')
            }]
        });
    } finally {
        await connector.disconnectProducer();
    }
    assert.equal(disconnect.mock.callCount(), 1);
});

// 验证分区参数在建立连接前检查
it('producer: reject an invalid partition before connecting', async (t) => {
    const connector = kafkaConnectorFactory({
        brokers
    });
    const connect = t.mock.method(connector, 'connectProducer', async () => {});
    const producer = topicProducerFactory(connector, {
        topic: {
            name: 'events'
        }
    });
    await assert.rejects(producer.publish('hello', {
        partition: -1
    }), RangeError);
    assert.equal(connect.mock.callCount(), 0);
});
