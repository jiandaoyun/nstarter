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

it('entry: share constructors between import and require', () => {
    const require = createRequire(import.meta.url);
    const commonJs = require('nstarter-kafka');
    assert.equal(commonJs.KafkaConnector, KafkaConnector);
    assert.equal(commonJs.KafkaProducer, KafkaProducer);
});

it('connector: reject an empty broker list', () => {
    assert.throws(() => kafkaConnectorFactory({
        brokers: []
    }), /At least one Kafka broker/);
});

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
        await second.publish('hello', {
            partition: 0
        });
        assert.equal(connect.mock.callCount(), 1);
        assert.equal(published.mock.callCount(), 1);
        assert.deepEqual(send.mock.calls[0].arguments[0], {
            topic: 'events',
            messages: [{
                key: 'default',
                headers: {},
                partition: 0,
                value: Buffer.from('hello')
            }]
        });
    } finally {
        await connector.disconnectProducer();
    }
    assert.equal(disconnect.mock.callCount(), 1);
});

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
