/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * 测试 Kafka 连接器的生产客户端生命周期与消息发送。
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import ConfluentKafka from '@confluentinc/kafka-javascript';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ConsumerMode, DEFAULT_POLL_TIMEOUT, KafkaConnector, kafkaConnectorFactory } from 'nstarter-kafka';
import * as sinon from 'sinon';
import { startKafkaFixture } from './KafkaFixture.js';

const { KafkaJS, RdKafka } = ConfluentKafka;

describe('test: Kafka connector', (): void => {
    const sandbox = sinon.createSandbox();
    const config = { brokers: [{ host: 'localhost' }] };

    afterEach((): void => {
        sandbox.restore();
    });

    describe('constructor', (): void => {
        // 验证空 broker 列表在构造阶段报错
        it('connector: 拒绝空 broker 列表', (): void => {
            // 直接构造连接器，观察配置检查抛出的异常
            assert.throws((): void => {
                new KafkaConnector({ brokers: [] });
            }, /At least one Kafka broker is required/);
        });
    });

    describe('connectProducer', (): void => {
        it('connector: 连接失败后再次调用时使用新客户端', async (): Promise<void> => {
            // 让第一个客户端连接失败，第二个客户端连接成功
            const kafka = new KafkaJS.Kafka();
            const first = kafka.producer();
            const second = kafka.producer();
            const error = new Error('connect failed');
            const fail = sandbox.stub(first, 'connect').rejects(error);
            const recover = sandbox.stub(second, 'connect').resolves();
            sandbox.stub(second, 'disconnect').resolves();
            const createProducer = sandbox.stub(KafkaJS.Kafka.prototype, 'producer').returns(second);
            createProducer.onFirstCall().returns(first);
            const connector = kafkaConnectorFactory(config);

            // 确认首次调用返回原始错误，且新客户端还未建立连接
            await assert.rejects(connector.connectProducer(), (err): boolean => err === error);
            sinon.assert.calledOnce(fail);
            sinon.assert.notCalled(recover);

            try {
                // 再次调用后才连接替换后的客户端
                await connector.connectProducer();
                sinon.assert.calledOnce(recover);
            } finally {
                await connector.disconnectProducer();
            }
        });
    });

    describe('disconnectProducer', (): void => {
        // 验证关闭空闲连接器时无需断开底层客户端
        it('connector: 直接关闭空闲连接器', async (): Promise<void> => {
            // 记录空闲客户端上的断开调用
            const client = new KafkaJS.Kafka().producer();
            const disconnect = sandbox.stub(client, 'disconnect').resolves();
            sandbox.stub(KafkaJS.Kafka.prototype, 'producer').returns(client);
            const connector = kafkaConnectorFactory(config);

            await connector.disconnectProducer();
            sinon.assert.notCalled(disconnect);
        });

        // 验证并发关闭共用一次底层断开操作
        it('connector: 并发关闭', async (): Promise<void> => {
            // 先把连接器切换到已连接状态
            const client = new KafkaJS.Kafka().producer();
            sandbox.stub(client, 'connect').resolves();
            const disconnect = sandbox.stub(client, 'disconnect').resolves();
            sandbox.stub(KafkaJS.Kafka.prototype, 'producer').returns(client);
            const connector = kafkaConnectorFactory(config);
            await connector.connectProducer();

            // 并发请求关闭并等待两次调用都返回
            await Promise.all([connector.disconnectProducer(), connector.disconnectProducer()]);
            sinon.assert.calledOnce(disconnect);
        });
    });

    describe('publish', (): void => {
        // 验证连续发送两条消息都收到 broker 的成功确认
        it('connector-publish: 发送消息', { timeout: 15_000 }, async (): Promise<void> => {
            const fixture = await startKafkaFixture();
            const { connector } = fixture;
            const topic = 'connector-test';
            try {
                // 使用同一个连接器依次发送两条消息
                const [first] = await connector.publish({
                    topic,
                    messages: [{
                        value: 'first'
                    }]
                });
                const [second] = await connector.publish({
                    topic,
                    messages: [{
                        value: 'second'
                    }]
                });

                // 两次投递都返回目标 topic 和成功状态
                assert.equal(first?.topicName, topic);
                assert.equal(first?.errorCode, 0);
                assert.equal(second?.topicName, topic);
                assert.equal(second?.errorCode, 0);
            } finally {
                await fixture.close();
            }
        });

        it('connector-publish: beforeSend', async (): Promise<void> => {
            // 用 spy 和 stub 记录连接、回调和发送的先后顺序
            const client = new KafkaJS.Kafka().producer();
            const connect = sandbox.stub(client, 'connect').resolves();
            sandbox.stub(client, 'disconnect').resolves();
            const send = sandbox.stub(client, 'send').resolves([]);
            const beforeSend = sandbox.spy();
            sandbox.stub(KafkaJS.Kafka.prototype, 'producer').returns(client);
            const connector = kafkaConnectorFactory(config);
            const record = { topic: 'connector-test', messages: [{ value: 'message' }] };

            try {
                await connector.publish(record, beforeSend);
                // 校验调用顺序及交给 SDK 的原始记录
                sinon.assert.callOrder(connect, beforeSend, send);
                sinon.assert.calledOnce(beforeSend);
                sinon.assert.calledOnceWithExactly(send, record);
            } finally {
                await connector.disconnectProducer();
            }
        });
    });

    describe('createCallbackConsumer', (): void => {
        // 验证回调客户端将消费者组和手动提交配置传给 SDK
        it('connector: callback 客户端使用指定的消费者组和手动提交配置', (): void => {
            // 用未连接的 SDK 客户端作为创建结果，截获传入的配置
            const sdk = new KafkaJS.Kafka();
            const client = sdk.consumer({ 'group.id': 'callback-test-group' });
            const createConsumer = sandbox.stub(KafkaJS.Kafka.prototype, 'consumer').returns(client);
            const connector = kafkaConnectorFactory(config);

            const result = connector.createCallbackConsumer({
                mode: ConsumerMode.callback,
                groupId: 'callback-test-group',
                heartbeatInterval: 500,
                onMessage: (): void => {}
            });

            // 断言原样返回 SDK 客户端，并将组配置交给 SDK
            assert.equal(result, client);
            sinon.assert.calledOnceWithExactly(createConsumer, {
                'group.id': 'callback-test-group',
                'enable.auto.commit': false,
                'allow.auto.create.topics': false,
                'auto.offset.reset': 'latest',
                'heartbeat.interval.ms': 500
            });
        });
    });

    describe('createPullConsumer', (): void => {
        // 验证省略 pollTimeout 时使用默认值
        it('connector: pull 客户端使用默认超时', (): void => {
            // 观察原生客户端收到的超时参数，无需连接 broker
            const setTimeout = sandbox.spy(RdKafka.KafkaConsumer.prototype, 'setDefaultConsumeTimeout');
            const connector = kafkaConnectorFactory(config);
            const client = connector.createPullConsumer({
                mode: ConsumerMode.pull,
                groupId: 'pull-test-group',
                onMessage: (): void => {}
            });

            assert.ok(client instanceof RdKafka.KafkaConsumer);
            sinon.assert.calledOnceWithExactly(setTimeout, DEFAULT_POLL_TIMEOUT);
        });

        // 验证自定义 pollTimeout 会传给原生客户端
        it('connector: pull 客户端使用指定的超时', (): void => {
            // 显式提供与默认值不同的超时
            const pollTimeout = 200;
            const setTimeout = sandbox.spy(RdKafka.KafkaConsumer.prototype, 'setDefaultConsumeTimeout');
            const connector = kafkaConnectorFactory(config);
            const client = connector.createPullConsumer({
                mode: ConsumerMode.pull,
                groupId: 'pull-test-group',
                pollTimeout,
                onMessage: (): void => {}
            });

            assert.ok(client instanceof RdKafka.KafkaConsumer);
            sinon.assert.calledOnceWithExactly(setTimeout, pollTimeout);
        });
    });
});
