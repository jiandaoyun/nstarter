/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * 测试 Kafka 消费者的连接、回调消费、主动拉取和 offset 提交。
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import ConfluentKafka from '@confluentinc/kafka-javascript';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { afterEach, describe, it } from 'node:test';
import {
    ConsumerEvents,
    ConsumerMode,
    KafkaConsumer,
    RetryMethod,
    kafkaConnectorFactory,
    topicConsumerFactory
} from 'nstarter-kafka';
import type { ICallbackConsumerConfig, IKafkaMessage, TConsumerErrorPhase } from 'nstarter-kafka';
import * as sinon from 'sinon';
import { readGroupOffset, seedGroupOffset, startKafkaFixture } from './KafkaFixture.js';
import type { TKafkaFixture } from './KafkaFixture.js';

// 超时时限
const testOptions = { timeout: 15_000 };

describe('test: Kafka consumer', (): void => {
    let fixture: TKafkaFixture | undefined;
    let consumer: KafkaConsumer | undefined;

    const localOptions: ICallbackConsumerConfig = {
        mode: ConsumerMode.callback,
        groupId: 'consumer-test-group',
        onMessage: (): void => {}
    };
    const localTopic = { name: 'consumer-test' };

    /**
     * 启动当前用例使用的模拟 broker，供清理钩子释放
     */
    const openFixture = async (): Promise<TKafkaFixture> => {
        fixture = await startKafkaFixture();
        return fixture;
    };

    afterEach(async (): Promise<void> => {
        try {
            await consumer?.stop();
        } finally {
            consumer = undefined;
            const currentFixture = fixture;
            fixture = undefined;
            await currentFixture?.close();
        }
    }, testOptions);

    describe('constructor', (): void => {
        // 验证非整数重试次数在构造阶段报错
        it('consumer: 拒绝非整数重试次数', (): void => {
            const connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });

            // 直接构造消费者以触发重试配置校验
            assert.throws((): void => {
                new KafkaConsumer(connector, {
                    ...localOptions,
                    topic: localTopic,
                    retryTimes: 1.5
                });
            }, /Kafka retryTimes must be an integer/);
        });
    });

    describe('topic', (): void => {
        // 验证消费者公开配置的 topic
        it('consumer: 返回配置的 topic', (): void => {
            // 创建未连接的消费者，通过公开 getter 读取配置
            const connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });
            consumer = topicConsumerFactory(connector, {
                ...localOptions,
                topic: localTopic
            });

            assert.equal(consumer.topic, localTopic);
        });
    });

    describe('start', (): void => {
        // 验证并发启动共用连接，关闭期间发起的启动在关闭后共建一个新客户端
        it('consumer: share concurrent starts and restart after disconnect', async (): Promise<void> => {
            const connector = kafkaConnectorFactory({
                brokers: [{
                    host: 'localhost'
                }]
            });
            const options = {
                ...localOptions,
                mode: ConsumerMode.pull,
                topic: localTopic
            } as const;
            const first = connector.createPullConsumer(options);
            const second = connector.createPullConsumer(options);
            const record = {
                topic: localTopic.name,
                partition: 0,
                offset: 0,
                value: Buffer.from('message')
            };
            const sandbox = sinon.createSandbox();
            try {
                const createClient = sandbox.stub(connector, 'createPullConsumer');
                createClient.onFirstCall()
                    .returns(first);
                createClient.onSecondCall()
                    .returns(second);
                const connect = sandbox.stub(first, 'connect');
                sandbox.stub(first, 'subscribe');
                const disconnect = sandbox.stub(first, 'disconnect');
                sandbox.stub(second, 'connect')
                    .callsArgAsync(1);
                const subscribe = sandbox.stub(second, 'subscribe');
                sandbox.stub(second, 'disconnect')
                    .callsArgAsync(0);
                const consume = sandbox.stub(second, 'consume')
                    .yields(null, [record]);
                const commit = sandbox.stub(second, 'commitCb')
                    .yields(null);

                // 挂起首次连接，让两次启动、停止和两次重启按确定顺序重叠
                const pullConsumer = topicConsumerFactory(connector, options);
                const starts = [pullConsumer.start(), pullConsumer.start()];
                const stop = pullConsumer.stop();
                const restarts = [pullConsumer.start(), pullConsumer.start()];
                sinon.assert.calledOnce(createClient);
                sinon.assert.notCalled(disconnect);
                connect.callArg(1);
                await Promise.all(starts);

                // 旧客户端断开完成之前，重启请求仍须等待
                sinon.assert.calledOnce(disconnect);
                sinon.assert.calledOnce(createClient);
                disconnect.callArg(0);
                await Promise.all([stop, ...restarts]);

                // 验证重启复用新客户端，且通过它读取消息并提交下一条 offset
                sinon.assert.calledTwice(createClient);
                sinon.assert.calledOnceWithExactly(subscribe, [localTopic.name]);
                const messages = await pullConsumer.consumeMessages();
                const contents = messages.map(message => message.content?.toString());
                assert.deepEqual(contents, ['message']);
                sinon.assert.calledOnce(consume);
                sinon.assert.calledOnceWithExactly(commit, [{
                    topic: localTopic.name,
                    partition: 0,
                    offset: 1
                }], sinon.match.func);
                await pullConsumer.stop();
            } finally {
                sandbox.restore();
            }
        });

        it('consumer: 重启后从已提交的 offset 继续拉取', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'restart-test' };
            const groupId = 'restart-test-group';
            await connector.publish({
                topic: topic.name,
                messages: [{ partition: 0, value: 'first' }, { partition: 0, value: 'second' }]
            });
            // 预设消费组的起点，避免从 latest 跳过已投递的消息
            await seedGroupOffset(connector, topic, groupId);
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                pollTimeout: 5000,
                onMessage: (): void => {}
            });
            // 先消费第一条消息，留下第二条用于验证重启位置
            await consumer.start();
            const first = await consumer.consumeMessages(1);
            assert.deepEqual(first.map((message): string => message.offset), ['0']);
            // 重启前先确认 broker 保存了下一条消息的 offset
            assert.equal(await readGroupOffset(connector, topic, groupId), 1);
            await consumer.stop();
            // 重启同一个实例，验证从已提交位置读取剩余消息
            await consumer.start();
            const second = await consumer.consumeMessages(1);
            assert.deepEqual(second.map((message): string => message.offset), ['1']);
            assert.equal(await readGroupOffset(connector, topic, groupId), 2);
        });

        it('consumer: 回调消费收到消息并提交下一条 offset', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'callback-test' };
            const groupId = 'callback-test-group';
            await connector.publish({
                topic: topic.name,
                messages: [
                    { partition: 0, key: 'first', headers: { source: 'test' }, value: Buffer.from('content') },
                    { partition: 0, key: 'second', headers: { source: 'override' }, value: null }
                ]
            });
            await seedGroupOffset(connector, topic, groupId);
            // 等待两个回调都执行，再检查消费内容和提交结果
            const received: IKafkaMessage[] = [];
            let notifyConsumed!: () => void;
            const consumed = new Promise<void>((resolve): void => { notifyConsumed = resolve; });
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.callback,
                groupId,
                onMessage: (message): void => {
                    received.push(message);
                    if (received.length === 2) {
                        notifyConsumed();
                    }
                }
            });
            await consumer.start();
            await consumed;
            // 停止时等待当前回调结束，再读取 broker 上的提交位置
            await consumer.stop();
            assert.deepEqual(received.map((message): string => message.offset), ['0', '1']);
            assert.deepEqual(received.map((message): string | undefined => message.key?.toString()), ['first', 'second']);
            assert.equal(received[0].content?.toString(), 'content');
            assert.equal(received[1].content, null);
            assert.equal(received[0].properties.headers?.source?.toString(), 'test');
            assert.equal(received[1].properties.headers?.source?.toString(), 'override');
            assert.equal(await readGroupOffset(connector, topic, groupId), 2);
        });

        it('consumer: 回调消费重试', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'retry-test' };
            const groupId = 'retry-test-group';
            await connector.publish({ topic: topic.name, messages: [{ partition: 0, value: 'recover' }] });
            await seedGroupOffset(connector, topic, groupId);

            // 首次回调抛错，保留异常对象以校验 retry 事件
            const failure = new Error('handler failed');
            const attempts: string[] = [];
            const retries: [Error, string, number][] = [];
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.callback,
                groupId,
                retryTimes: 2,
                retryDelay: 0,
                onMessage: (message): void => {
                    attempts.push(message.offset);
                    if (attempts.length === 1) {
                        throw failure;
                    }
                }
            });
            consumer.on(ConsumerEvents.retry, (error, message, attempt): void => {
                retries.push([error, message.offset, attempt]);
            });
            // 在启动前订阅完成事件，避免漏掉已排队消息的处理结果
            const finished = once(consumer, ConsumerEvents.finish);
            await consumer.start();
            await finished;
            await consumer.stop();

            assert.deepEqual(attempts, ['0', '0']);
            assert.deepEqual(retries, [[failure, '0', 2]]);
            assert.equal(await readGroupOffset(connector, topic, groupId), 1);
        });

        // 重投策略每次只处理一次，达到尝试上限前各副本沿用首次投递时间
        it('consumer: 回调消费失败后重投至尝试上限', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'failed-consumption-test' };
            const groupId = 'failed-consumption-test-group';
            await connector.publish({
                topic: topic.name,
                messages: [{ partition: 0, key: 'fail', value: null, headers: { source: 'test' } }]
            });
            await seedGroupOffset(connector, topic, groupId);

            // 每次回调都失败，记录原消息与重投副本各自的 offset
            const failure = new Error('handler failed');
            const attempts: string[] = [];
            const retries: [string, number][] = [];
            const finished: string[] = [];
            const received = new Map<string, IKafkaMessage>();
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.callback,
                groupId,
                retryMethod: RetryMethod.republish,
                retryTimes: 3,
                retryDelay: 0,
                timeout: 60_000,
                onMessage: (message): void => {
                    attempts.push(message.offset);
                    received.set(message.offset, message);
                    throw failure;
                }
            });
            consumer.on(ConsumerEvents.retry, (_error, message, attempt): void => {
                retries.push([message.offset, attempt]);
            });
            consumer.on(ConsumerEvents.finish, (message): void => { finished.push(message.offset); });
            const exhausted = once(consumer, ConsumerEvents.error);
            const publish = sinon.spy(connector, 'publish');
            try {
                await consumer.start();
                // 重投副本耗尽尝试次数后才上报业务错误
                const [error, message, phase] = await exhausted;
                await consumer.stop();

                sinon.assert.calledTwice(publish);
                assert.equal(error, failure);
                assert.equal(message.offset, '2');
                assert.equal(phase, 'process');
                assert.deepEqual(attempts, ['0', '1', '2']);
                assert.deepEqual(retries, [['0', 2], ['1', 3]]);
                assert.deepEqual(finished, []);
                const republished = received.get('2');
                assert.equal(republished?.partition, 0);
                assert.equal(republished?.key?.toString(), 'fail');
                assert.equal(republished?.content, null);
                assert.equal(republished?.properties.headers?.source?.toString(), 'test');
                assert.equal(received.get('1')?.properties.headers?.['x-retry-times'], '1');
                assert.equal(republished?.properties.headers?.['x-retry-times'], '2');
                assert.equal(received.get('1')?.properties.headers?.['x-retry-group-id'], groupId);
                assert.equal(republished?.properties.headers?.['x-retry-group-id'], groupId);
                // 原记录没有时间 header，重投时沿用原记录的 Kafka 时间戳
                const publishTime = received.get('0')?.properties.timestamp;
                assert.ok(publishTime);
                assert.equal(received.get('1')?.properties.headers?.['x-publish-time'], publishTime);
                assert.equal(republished?.properties.headers?.['x-publish-time'], publishTime);
                assert.equal(await readGroupOffset(connector, topic, groupId), 3);
            } finally {
                publish.restore();
            }
        });
    });

    describe('stop', (): void => {
        // 验证未启动的消费者可以直接关闭
        it('consumer: 直接停止空闲消费者', async (): Promise<void> => {
            // 利用 spy 确认关闭空闲实例时不会创建客户端
            const connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });
            const createClient = sinon.spy(connector, 'createCallbackConsumer');
            consumer = topicConsumerFactory(connector, {
                ...localOptions,
                topic: localTopic
            });

            try {
                await consumer.stop();
                sinon.assert.notCalled(createClient);
            } finally {
                createClient.restore();
            }
        });

        // 验证并发停止回调消费者时只断开一次
        it('consumer: 并发停止回调消费者', async (): Promise<void> => {
            const sandbox = sinon.createSandbox();
            const connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });
            const client = new ConfluentKafka.KafkaJS.Kafka().consumer({ 'group.id': localOptions.groupId });
            try {
                // 模拟 SDK 的启动过程，让消费者进入连接成功状态
                sandbox.stub(client, 'connect').resolves();
                sandbox.stub(client, 'subscribe').resolves();
                sandbox.stub(client, 'run').resolves();
                const disconnect = sandbox.stub(client, 'disconnect').resolves();
                sandbox.stub(connector, 'createCallbackConsumer').returns(client);
                consumer = topicConsumerFactory(connector, {
                    ...localOptions,
                    topic: localTopic
                });
                await consumer.start();

                // 同时请求两次停止，验证底层共用一次断开
                await Promise.all([consumer.stop(), consumer.stop()]);
                sinon.assert.calledOnce(disconnect);
            } finally {
                try {
                    await consumer?.stop();
                } finally {
                    sandbox.restore();
                }
            }
        });

        // 验证停止时等待进行中的拉取提交 offset
        it('consumer: 停止前等待当前拉取完成', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'stop-active-pull-test' };
            const groupId = 'stop-active-pull-test-group';
            // 预置一条消息和起始 offset，确保主动拉取进入业务回调
            await connector.publish({
                topic: topic.name,
                messages: [{
                    partition: 0,
                    value: 'message'
                }]
            });
            await seedGroupOffset(connector, topic, groupId);

            // 用两个 Promise 明确控制处理开始和结束
            let notifyStarted!: () => void;
            const started = new Promise<void>((resolve): void => {
                notifyStarted = resolve;
            });
            let releaseHandler!: () => void;
            const handlerReleased = new Promise<void>((resolve): void => {
                releaseHandler = resolve;
            });
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                pollTimeout: 5000,
                onMessage: async (): Promise<void> => {
                    notifyStarted();
                    await handlerReleased;
                }
            });
            const sandbox = sinon.createSandbox();
            const createClient = sandbox.spy(connector, 'createPullConsumer');
            try {
                await consumer.start();
                const disconnect = sandbox.spy(createClient.firstCall.returnValue, 'disconnect');
                const batch = consumer.consumeMessages();
                let stopped: Promise<void> | undefined;
                try {
                    // 等到回调被阻塞后再关闭，确认尚未断开
                    await Promise.race([
                        started,
                        batch.then((): never => {
                            throw new Error('Expected the pull to reach the message handler.');
                        })
                    ]);
                    stopped = consumer.stop();
                    await assert.rejects(consumer.consumeMessages(), /Start the Kafka pull consumer/);
                    sinon.assert.notCalled(disconnect);
                } finally {
                    // 释放回调并收尾，避免断言失败时遗留进行中的消费任务
                    releaseHandler();
                    await Promise.all([batch, stopped]);
                }

                // 关闭完成后，应已提交下一条 offset 并断开一次
                sinon.assert.calledOnce(disconnect);
                assert.equal(await readGroupOffset(connector, topic, groupId), 1);
            } finally {
                sandbox.restore();
            }
        });
    });

    describe('consumeMessages', (): void => {
        const invalidBatchSize = {
            name: 'RangeError',
            message: 'Kafka maxMessages must be an integer between 1 and 512.'
        };

        /**
         * 创建未启动的拉取消费者，用于检查拉取参数和启动状态
         */
        const createIdlePullConsumer = (): KafkaConsumer => {
            const connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });
            return topicConsumerFactory(connector, {
                ...localOptions,
                topic: localTopic,
                mode: ConsumerMode.pull
            });
        };

        // 验证批次大小至少为 1
        it('consumer: 拒绝拉取 0 条消息', async (): Promise<void> => {
            // 未连接时传入 0，确认先得到参数错误
            const pullConsumer = createIdlePullConsumer();
            await assert.rejects(pullConsumer.consumeMessages(0), invalidBatchSize);
        });

        // 验证批次大小必须是整数
        it('consumer: 拒绝非整数拉取数量', async (): Promise<void> => {
            // 传入范围内的小数以单独验证整数约束
            const pullConsumer = createIdlePullConsumer();
            await assert.rejects(pullConsumer.consumeMessages(1.5), invalidBatchSize);
        });

        // 验证批次大小最多为 512
        it('consumer: 拒绝单次拉取超过 512 条消息', async (): Promise<void> => {
            // 传入刚超过上限的整数
            const pullConsumer = createIdlePullConsumer();
            await assert.rejects(pullConsumer.consumeMessages(513), invalidBatchSize);
        });

        // 验证主动拉取前必须先启动消费者
        it('consumer: 拒绝在启动前拉取消息', async (): Promise<void> => {
            // 创建拉取消费者后立即请求一批消息
            const pullConsumer = createIdlePullConsumer();
            await assert.rejects(pullConsumer.consumeMessages(), /Start the Kafka pull consumer/);
        });

        // 验证回调模式不能调用主动拉取接口
        it('consumer: 拒绝在回调模式下主动拉取', async (): Promise<void> => {
            // 回调消费者应在尝试访问拉取客户端前拒绝调用
            const connector = kafkaConnectorFactory({ brokers: [{ host: 'localhost' }] });
            consumer = topicConsumerFactory(connector, {
                ...localOptions,
                topic: localTopic
            });

            await assert.rejects(consumer.consumeMessages(), /Kafka consumer requires pull mode/);
        });

        // 主动拉取遵守批次限制，逐条处理、提交，并在追平后返回空数组
        it('consumer: 按批次拉取消息并提交 offset', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'pull-test' };
            const groupId = 'pull-test-group';
            await connector.publish({
                topic: topic.name,
                messages: [{ partition: 0, value: 'first' }, { partition: 0, value: 'second' }]
            });
            await seedGroupOffset(connector, topic, groupId);
            const handled: string[] = [];
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                pollTimeout: 5000,
                onMessage: (message): void => { handled.push(message.offset); }
            });

            await consumer.start();
            // 先拉取一条，确认同批不会多处理下一条消息
            const first = await consumer.consumeMessages(1);
            assert.deepEqual(first.map((message): string | undefined => message.content?.toString()), ['first']);
            assert.equal(await readGroupOffset(connector, topic, groupId), 1);

            // 拉取剩余消息后再次请求，确认没有重复处理
            const second = await consumer.consumeMessages(1);
            assert.deepEqual(second.map((message): string | undefined => message.content?.toString()), ['second']);
            assert.deepEqual(handled, ['0', '1']);
            assert.deepEqual(await consumer.consumeMessages(1), []);
            assert.equal(await readGroupOffset(connector, topic, groupId), 2);
        });

        // 跳过其他组的重投副本时仍提交 offset，本组副本、空目标组和普通消息照常处理
        it('consumer: 跳过其他组的重投消息并提交 offset', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'retry-group-test' };
            const groupId = 'retry-group-test-group';
            await connector.publish({
                topic: topic.name,
                messages: [
                    { partition: 0, value: 'other group', headers: { 'x-retry-group-id': 'other-group' } },
                    { partition: 0, value: 'current group', headers: { 'x-retry-group-id': Buffer.from(groupId) } },
                    { partition: 0, value: 'empty group', headers: { 'x-retry-group-id': '' } },
                    { partition: 0, value: 'ordinary' }
                ]
            });
            await seedGroupOffset(connector, topic, groupId);

            const handled: string[] = [];
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                pollTimeout: 5000,
                onMessage: (message): void => { handled.push(message.offset); }
            });
            await consumer.start();

            // 单独拉取其他组的副本，确认它未进入结果和业务回调
            assert.deepEqual(await consumer.consumeMessages(1), []);
            assert.deepEqual(handled, []);
            assert.equal(await readGroupOffset(connector, topic, groupId), 1);

            // 逐条验证本组、空目标组和无 header 的记录都进入回调
            const ownRetry = await consumer.consumeMessages(1);
            const emptyGroup = await consumer.consumeMessages(1);
            const ordinary = await consumer.consumeMessages(1);
            assert.deepEqual(ownRetry.map((message): string => message.offset), ['1']);
            assert.equal(ownRetry[0]?.properties.headers?.['x-retry-group-id'], groupId);
            assert.deepEqual(emptyGroup.map((message): string => message.offset), ['2']);
            assert.equal(emptyGroup[0]?.properties.headers?.['x-retry-group-id'], undefined);
            assert.deepEqual(ordinary.map((message): string => message.offset), ['3']);
            assert.deepEqual(handled, ['1', '2', '3']);
            assert.equal(await readGroupOffset(connector, topic, groupId), 4);
        });

        /**
         * 验证 finish 监听器异常不会影响消息处理和 offset 提交
         * @param retryMethod - 当前消费者的失败处理策略
         */
        const assertFinishListenerFailure = async (retryMethod: RetryMethod): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'finish-listener-failure-test' };
            const groupId = 'finish-listener-failure-test-group';
            // 预置一条可成功处理的消息
            await connector.publish({ topic: topic.name, messages: [{ partition: 0, value: 'message' }] });
            await seedGroupOffset(connector, topic, groupId);

            const handled: string[] = [];
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                retryMethod,
                retryTimes: 2,
                retryDelay: 0,
                pollTimeout: 5000,
                onMessage: (message): void => {
                    handled.push(message.offset);
                }
            });
            // 在业务成功后触发监听器异常，观察是否误入失败处理
            const finish = sinon.spy((): void => {
                throw new Error('finish listener failed');
            });
            const error = sinon.spy();
            consumer.on(ConsumerEvents.finish, finish);
            consumer.on(ConsumerEvents.error, error);
            const publish = sinon.spy(connector, 'publish');
            try {
                await consumer.start();
                const messages = await consumer.consumeMessages();

                // 业务只执行一次，offset 正常提交
                assert.deepEqual(handled, ['0']);
                assert.deepEqual(messages.map((message): string => message.offset), ['0']);
                sinon.assert.calledOnce(finish);
                sinon.assert.notCalled(error);
                sinon.assert.notCalled(publish);
                assert.equal(await readGroupOffset(connector, topic, groupId), 1);
            } finally {
                publish.restore();
            }
        };

        it('consumer: 本地重试模式下 finish 监听器抛错后仍提交 offset', testOptions, async (): Promise<void> => {
            // 确认监听器异常不会触发第二次业务处理
            await assertFinishListenerFailure(RetryMethod.retry);
        });

        it('consumer: 重投模式下 finish 监听器抛错后仍提交 offset', testOptions, async (): Promise<void> => {
            // 确认监听器异常不会触发向 broker 重投
            await assertFinishListenerFailure(RetryMethod.republish);
        });

        it('consumer: 本地重试耗尽后提交 offset', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'failed-local-retry-test' };
            const groupId = 'failed-local-retry-test-group';
            await connector.publish({ topic: topic.name, messages: [{ partition: 0, value: 'fail' }] });
            await seedGroupOffset(connector, topic, groupId);

            const failure = new Error('handler failed');
            const attempts: string[] = [];
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                retryTimes: 2,
                retryDelay: 0,
                pollTimeout: 5000,
                onMessage: (message): void => {
                    attempts.push(message.offset);
                    throw failure;
                }
            });
            // 在消费前订阅错误事件并记录是否调用重投接口
            const failed = once(consumer, ConsumerEvents.error);
            const publish = sinon.spy(connector, 'publish');
            try {
                await consumer.start();
                const messages = await consumer.consumeMessages();
                const [error, message, phase] = await failed;
                assert.equal(error, failure);
                assert.equal(message.offset, '0');
                assert.equal(phase, 'process');
                assert.deepEqual(attempts, ['0', '0']);
                assert.deepEqual(messages.map((item): string => item.offset), ['0']);
                sinon.assert.notCalled(publish);
                assert.equal(await readGroupOffset(connector, topic, groupId), 1);
            } finally {
                publish.restore();
            }
        });

        it('consumer: 超过重投时间窗口后提交原消息的 offset', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'expired-republish-test' };
            const groupId = 'expired-republish-test-group';
            // 写入已经过期的首次投递时间，无需等待实际超时
            await connector.publish({
                topic: topic.name,
                messages: [{
                    partition: 0,
                    value: 'expired',
                    headers: { 'x-publish-time': (Date.now() - 60_000).toString() }
                }]
            });
            await seedGroupOffset(connector, topic, groupId);

            const failure = new Error('handler failed');
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                retryMethod: RetryMethod.republish,
                retryTimes: 2,
                retryDelay: 0,
                timeout: 1000,
                pollTimeout: 5000,
                onMessage: (): void => { throw failure; }
            });
            // 在消费前订阅错误事件并记录是否调用重投接口
            const failed = once(consumer, ConsumerEvents.error);
            const publish = sinon.spy(connector, 'publish');
            try {
                await consumer.start();
                const messages = await consumer.consumeMessages();
                const [error, message, phase] = await failed;
                assert.equal(error, failure);
                assert.equal(message.offset, '0');
                assert.equal(phase, 'process');
                sinon.assert.notCalled(publish);
                assert.deepEqual(messages.map((item): string => item.offset), ['0']);
                assert.equal(await readGroupOffset(connector, topic, groupId), 1);
            } finally {
                publish.restore();
            }
        });

        it('consumer: 抛出重投失败并提交原消息的 offset', testOptions, async (): Promise<void> => {
            const { connector } = await openFixture();
            const topic = { name: 'failed-republish-test' };
            const groupId = 'failed-republish-test-group';
            await connector.publish({ topic: topic.name, messages: [{ partition: 0, value: 'fail' }] });
            await seedGroupOffset(connector, topic, groupId);

            const failure = new Error('handler failed');
            const publishFailure = new Error('republish failed');
            const errors: [Error, string, TConsumerErrorPhase][] = [];
            consumer = topicConsumerFactory(connector, {
                topic,
                mode: ConsumerMode.pull,
                groupId,
                retryMethod: RetryMethod.republish,
                retryTimes: 2,
                retryDelay: 0,
                pollTimeout: 5000,
                onMessage: (): void => { throw failure; }
            });
            consumer.on(ConsumerEvents.error, (err, message, phase): void => {
                errors.push([err, message.offset, phase]);
            });
            await consumer.start();

            // 让 connector 只在重投时失败，原消息已经写入 broker
            const publish = sinon.stub(connector, 'publish').rejects(publishFailure);
            try {
                await assert.rejects(consumer.consumeMessages(), publishFailure);
                // 发送失败向调用方抛出，原消息的位置仍提交给 broker
                sinon.assert.calledOnce(publish);
                assert.deepEqual(errors, [[publishFailure, '0', 'republish']]);
                assert.equal(await readGroupOffset(connector, topic, groupId), 1);
            } finally {
                publish.restore();
            }
        });
    });
});
