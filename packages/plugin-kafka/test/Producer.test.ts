/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * 测试 Kafka 生产者的连接、投递参数和错误传递。
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import type { KafkaJS } from '@confluentinc/kafka-javascript';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { KafkaProducer, ProducerEvents, kafkaConnectorFactory, topicProducerFactory } from 'nstarter-kafka';
import type { KafkaConnector } from 'nstarter-kafka';
import * as sinon from 'sinon';

describe('test: Kafka producer', (): void => {
    const sandbox = sinon.createSandbox();
    const topic = { name: 'producer-test' };
    let connector: KafkaConnector;

    beforeEach((): void => {
        connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });
    });

    afterEach((): void => {
        sandbox.restore();
    });

    describe('constructor', (): void => {
        it('producer: 创建生产者时延迟连接', (): void => {
            // 记录构造期间是否请求了生产连接
            const connect = sandbox.stub(connector, 'connectProducer').resolves();
            new KafkaProducer(connector, { topic });

            sinon.assert.notCalled(connect);
        });
    });

    describe('topic', (): void => {
        it('producer: 返回配置的 topic', (): void => {
            // 通过公开 getter 读取工厂传入的 topic
            const producer = topicProducerFactory(connector, { topic });
            assert.equal(producer.topic, topic);
        });
    });

    describe('setup', (): void => {
        it('producer: 通过连接器建立生产连接', async (): Promise<void> => {
            // 在连接器边界记录建立连接的调用
            const connect = sandbox.stub(connector, 'connectProducer').resolves();
            const producer = topicProducerFactory(connector, { topic });

            await producer.setup();

            sinon.assert.calledOnceWithExactly(connect);
        });

        it('producer: 抛出连接错误', async (): Promise<void> => {
            // 只让连接器失败，观察 setup 返回的错误对象
            const error = new Error('connection failed');
            sandbox.stub(connector, 'connectProducer').rejects(error);
            const producer = topicProducerFactory(connector, { topic });

            await assert.rejects(producer.setup(), (err): boolean => err === error);
        });
    });

    describe('publish', (): void => {
        it('producer-publish: 使用默认参数和投递时间发送消息', async (): Promise<void> => {
            // 固定时钟并模拟 broker 的确认结果
            const publishTime = 1_800_000_000_000;
            sandbox.stub(Date, 'now').returns(publishTime);
            const receipt = [{ topicName: topic.name, partition: 0, errorCode: 0, baseOffset: '0' }];
            const publish = sandbox.stub(connector, 'publish').resolves(receipt);
            const producer = topicProducerFactory(connector, {
                topic,
                partition: 0,
                key: 'default',
                headers: {
                    source: 'test'
                }
            });

            // 校验调用方收到确认结果，连接器收到默认参数和编码后的内容
            assert.deepEqual(await producer.publish('message'), receipt);
            sinon.assert.calledOnce(publish);
            assert.deepEqual(publish.firstCall.args[0], {
                topic: topic.name,
                messages: [{
                    partition: 0,
                    key: 'default',
                    value: Buffer.from('message'),
                    headers: {
                        source: 'test',
                        'x-publish-time': publishTime.toString()
                    }
                }]
            });
        });

        it('producer-publish: 单条消息参数覆盖默认值', async (): Promise<void> => {
            // 设置与单条消息不同的默认分区、key 和 header
            const publishTime = 1_800_000_000_000;
            sandbox.stub(Date, 'now').returns(publishTime);
            const publish = sandbox.stub(connector, 'publish').resolves([]);
            const producer = topicProducerFactory(connector, {
                topic,
                partition: 0,
                key: 'default',
                headers: {
                    source: 'test',
                    retained: 'value'
                }
            });

            // 单次投递覆盖分区、key 和 source，断言合并后的完整记录
            await producer.publish('message', {
                partition: 1,
                key: 'override',
                headers: {
                    source: 'override'
                }
            });
            sinon.assert.calledOnce(publish);
            assert.deepEqual(publish.firstCall.args[0], {
                topic: topic.name,
                messages: [{
                    partition: 1,
                    key: 'override',
                    value: Buffer.from('message'),
                    headers: {
                        source: 'override',
                        retained: 'value',
                        'x-publish-time': publishTime.toString()
                    }
                }]
            });
        });

        it('producer-publish: 发送自定义编码结果', async (): Promise<void> => {
            // 设置可辨识的编码结果并捕获交给连接器的消息
            const publish = sandbox.stub(connector, 'publish').resolves([]);
            const encoded = Buffer.from('encoded:message');
            const producer = topicProducerFactory(connector, {
                topic,
                encoder: (): Buffer => encoded
            });

            await producer.publish('message');
            sinon.assert.calledOnce(publish);
            assert.equal(publish.firstCall.args[0].messages[0]?.value, encoded);
        });

        it('producer-publish: 发送编码器生成的 tombstone', async (): Promise<void> => {
            // 输入合法内容，由编码器将其转换成 Kafka tombstone
            const publish = sandbox.stub(connector, 'publish').resolves([]);
            const producer = topicProducerFactory(connector, {
                topic,
                encoder: (): null => null
            });

            await producer.publish('delete');
            sinon.assert.calledOnce(publish);
            assert.equal(publish.firstCall.args[0].messages[0]?.value, null);
        });

        it('producer-publish: 事件传递原始内容和合并后的参数', async (): Promise<void> => {
            // 模拟连接器调用发送前回调
            sandbox.stub(connector, 'publish').callsFake(
                async (_record, beforeSend): Promise<KafkaJS.RecordMetadata[]> => {
                    beforeSend?.();
                    return [];
                }
            );
            const producer = topicProducerFactory(connector, {
                topic,
                key: 'default'
            });
            const published = sandbox.spy();
            producer.on(ProducerEvents.publish, published);

            // 以单条 key 投递，断言监听器收到的事件参数
            await producer.publish('message', { key: 'override' });
            sinon.assert.calledOnce(published);
            assert.equal(published.firstCall.args[0], 'message');
            assert.equal(published.firstCall.args[1].key, 'override');
        });

        it('producer-publish: 抛出最终发送错误', async (): Promise<void> => {
            // 模拟底层发送失败并记录是否发生重复发送
            const error = new Error('delivery failed');
            const publish = sandbox.stub(connector, 'publish').rejects(error);
            const producer = topicProducerFactory(connector, { topic });

            await assert.rejects(producer.publish('message'), (err): boolean => err === error);

            sinon.assert.calledOnce(publish);
        });

        it('producer-publish: 拒绝负数分区', async (): Promise<void> => {
            // 观察无效分区是否被传给连接器
            const publish = sandbox.stub(connector, 'publish');
            const producer = topicProducerFactory(connector, { topic });

            await assert.rejects(producer.publish('message', { partition: -1 }), RangeError);

            sinon.assert.notCalled(publish);
        });

        it('producer-publish: 拒绝空值消息内容', async (): Promise<void> => {
            const publish = sandbox.stub(connector, 'publish');
            const producer = topicProducerFactory(connector, { topic });

            // 绕过 TypeScript 参数检查，模拟省略内容的调用
            await assert.rejects(Reflect.apply(producer.publish, producer, []), TypeError);
            sinon.assert.notCalled(publish);
        });

        it('producer-publish: 拒绝直接传入 null 内容', async (): Promise<void> => {
            const publish = sandbox.stub(connector, 'publish');
            const producer = topicProducerFactory(connector, { topic });

            // 直接传空值与由编码器生成 tombstone 是两种输入路径
            await assert.rejects(Reflect.apply(producer.publish, producer, [null]), TypeError);
            sinon.assert.notCalled(publish);
        });
    });
});
