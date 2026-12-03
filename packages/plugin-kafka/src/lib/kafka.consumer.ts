/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import type { KafkaJS, RdKafka } from '@confluentinc/kafka-javascript';
import retry from 'async-retry';
import { EventEmitter } from 'node:events';
import { Logger } from 'nstarter-core';
import { isNil, sleep } from 'nstarter-utils';
import {
    ConsumerEvents,
    DEFAULT_POLL_TIMEOUT,
    DEFAULT_RETRY_DELAY,
    DEFAULT_RETRY_TIMES,
    KAFKA_METADATA_HEADERS,
    MAX_PULL_BATCH_SIZE,
    PUBLISH_TIME_HEADER,
    REPUBLISH_COUNT_HEADER,
    RETRY_GROUP_ID_HEADER,
    REVOKE_PARTITIONS_CODE,
    RetryMethod
} from '../constants.js';
import { ConsumerMode, ConsumerStatus, parseHeader } from '../types.js';
import type {
    ICallbackConsumerConfig,
    IConsumerConfig,
    IKafkaHeaders,
    IKafkaMessage,
    IPullConsumerConfig,
    KafkaTopic,
    TCallbackConsumer,
    TConsumerClient,
    TConsumerErrorPhase,
    TConsumerOptions,
    TConsumerStatus,
    TPullConsumer
} from '../types.js';
import type { KafkaConnector } from './connector.js';

/** 消费事件 */
export declare interface KafkaConsumer {
    on:
        ((event: ConsumerEvents.run, listener: (message: IKafkaMessage) => void) => this) &
        ((event: ConsumerEvents.retry, listener: (err: Error, message: IKafkaMessage, attempt: number) => void) => this) &
        ((event: ConsumerEvents.error, listener: (err: Error, message: IKafkaMessage, phase: TConsumerErrorPhase) => void) => this) &
        ((event: ConsumerEvents.finish, listener: (message: IKafkaMessage, topic: KafkaTopic) => void) => this);
}

/**
 * 绑定项目 topic 的 Kafka 消费者
 *
 * 区分主动拉取 pull 和轮询 callback 消费模式
 */
export class KafkaConsumer extends EventEmitter {
    private readonly _connector: KafkaConnector;
    private readonly _options: TConsumerOptions;
    private _status: TConsumerStatus = ConsumerStatus.idle;
    private _client: TConsumerClient | null = null;
    private _clientTask: Promise<void> = Promise.resolve();
    private _consumeTask: Promise<IKafkaMessage[]> | null = null;
    private _revocations = 0;

    constructor(connector: KafkaConnector, options: IConsumerConfig) {
        super();
        this._connector = connector;
        const {
            retryMethod = RetryMethod.retry,
            retryTimes = DEFAULT_RETRY_TIMES,
            retryDelay = DEFAULT_RETRY_DELAY,
            timeout = 0
        } = options;
        if (!Number.isSafeInteger(retryTimes)) {
            throw new RangeError('Kafka retryTimes must be an integer, including the first attempt.');
        }
        if (!Number.isSafeInteger(retryDelay) || retryDelay < 0 || retryDelay > 2147483647) {
            throw new RangeError('Kafka retryDelay must be a non-negative integer within the timer limit.');
        }
        if (!Number.isSafeInteger(timeout) || timeout < 0) {
            throw new RangeError('Kafka timeout must be a non-negative integer in milliseconds.');
        }
        this._options = {
            ...options,
            retryMethod,
            retryDelay,
            retryTimes: Math.max(retryTimes, 1),
            timeout
        };
        if (options.mode === ConsumerMode.pull) {
            const { pollTimeout = DEFAULT_POLL_TIMEOUT } = options;
            if (!Number.isSafeInteger(pollTimeout) || pollTimeout < 0 || pollTimeout > 2147483647) {
                throw new RangeError('Kafka pollTimeout must be a non-negative 32-bit integer.');
            }
        }
    }

    public get topic(): KafkaTopic {
        return this._options.topic;
    }

    /**
     * ============== 状态控制 ==============
     */

    /**
     * 连接并订阅 topic，回调模式同时启动 eachMessage
     */
    public async start(): Promise<void> {
        while (this._status === ConsumerStatus.closing) {
            await this._clientTask;
        }
        if (this._status === ConsumerStatus.idle) {
            this._status = ConsumerStatus.connecting;
            this._clientTask = this._connect();
        }
        await this._clientTask;
    }


    /**
     * 等待当前消费操作完成并断开连接
     */
    public async stop(): Promise<void> {
        if (this._status === ConsumerStatus.idle) {
            return;
        }
        if (this._status !== ConsumerStatus.closing) {
            const connection = this._clientTask;
            this._status = ConsumerStatus.closing;
            this._clientTask = this._disconnect(connection);
        }
        await this._clientTask;
    }

    /**
     * 创建当前模式的客户端，连接失败时恢复为空闲状态
     */
    private async _connect(): Promise<void> {
        try {
            const options = this._options;
            this._client = options.mode === ConsumerMode.callback
                ? { mode: ConsumerMode.callback, client: await this._connectCallback(options) }
                : { mode: ConsumerMode.pull, client: await this._connectPull(options) };
            if (this._status === ConsumerStatus.connecting) {
                this._status = ConsumerStatus.connected;
            }
        } catch (err) {
            if (this._status === ConsumerStatus.connecting) {
                this._resetClient();
            }
            throw err;
        }
    }

    /**
     * 等待连接与当前拉取批次完成，再关闭客户端
     */
    private async _disconnect(connection: Promise<void>): Promise<void> {
        try {
            await connection;
            // 等待尚未完成的消费
            if (!isNil(this._consumeTask)) {
                await Promise.allSettled([this._consumeTask]);
            }
            const client = this._client;
            if (client === null) {
                return;
            }
            if (client.mode === ConsumerMode.pull) {
                await this._disconnectPull(client.client);
            } else {
                await client.client.disconnect();
            }
        } finally {
            this._resetClient();
        }
    }

    /**
     * 重置客户端
     */
    private _resetClient(): void {
        this._client = null;
        this._status = ConsumerStatus.idle;
        this._clientTask = Promise.resolve();
    }

    /**
     * 创建轮询 callback 客户端
     */
    private async _connectCallback(options: ICallbackConsumerConfig): Promise<TCallbackConsumer> {
        const client = this._connector.createCallbackConsumer(options);
        await client.connect();
        try {
            await client.subscribe({ topics: [this.topic.name] });
            await client.run({
                partitionsConsumedConcurrently: options.partitionsConsumedConcurrently ?? 1,
                eachMessage: (payload): Promise<void> => this._consumeCallback(client, payload)
            });
            return client;
        } catch (err) {
            await client.disconnect();
            throw err;
        }
    }

    /**
     * 创建主动拉取 pull 客户端
     */
    private async _connectPull(options: IPullConsumerConfig): Promise<TPullConsumer> {
        const client = this._connector.createPullConsumer(options);
        client.on('rebalance', (err): void => {
            if (err.code === REVOKE_PARTITIONS_CODE) {
                this._revocations++;
            }
        });
        await new Promise<void>((resolve, reject): void => {
            client.connect({}, (err): void => {
                if (isNil(err)) {
                    resolve();
                } else {
                    reject(err);
                }
            });
        });
        try {
            client.subscribe([this.topic.name]);
            return client;
        } catch (err) {
            await this._disconnectPull(client);
            throw err;
        }
    }

    /**
     * 关闭 pull 客户端
     */
    private async _disconnectPull(client: TPullConsumer): Promise<void> {
        return await new Promise<void>((resolve, reject): void => {
            client.disconnect((err): void => {
                if (isNil(err)) {
                    resolve();
                } else {
                    reject(err);
                }
            });
        });
    }

    /**
     * 获取已就绪且可继续消费的 pull 客户端
     */
    private _getPullClient(): TPullConsumer {
        if (this._options.mode !== ConsumerMode.pull) {
            throw new Error('Kafka consumer requires pull mode.');
        }
        if (this._status === ConsumerStatus.invalid) {
            throw new Error('Stop and restart the Kafka consumer before consuming messages again.');
        }
        const client = this._client;
        if (this._status !== ConsumerStatus.connected || client?.mode !== ConsumerMode.pull) {
            throw new Error('Start the Kafka pull consumer before consuming messages.');
        }
        return client.client;
    }

    /**
     * ============== 消费消息 ==============
     */

    /**
     * 主动拉取并逐条处理消息，返回本次已提交 offset 的消息
     */
    public async consumeMessages(maxMessages = 1): Promise<IKafkaMessage[]> {
        if (!Number.isSafeInteger(maxMessages) || maxMessages < 1 || maxMessages > MAX_PULL_BATCH_SIZE) {
            throw new RangeError(`Kafka maxMessages must be an integer between 1 and ${ MAX_PULL_BATCH_SIZE }.`);
        }
        const client = this._getPullClient();
        if (!isNil(this._consumeTask)) {
            throw new Error('Consumer is already in progress.');
        }
        this._consumeTask = this._consumeMessages(client, maxMessages).finally((): void => {
            this._consumeTask = null;
        });
        return await this._consumeTask;
    }

    /**
     * 将 eachMessage 提供的记录传给共用的消费流程
     */
    private async _consumeCallback(client: TCallbackConsumer, payload: KafkaJS.EachMessagePayload): Promise<void> {
        const { topic, partition, message: record } = payload;
        const headers = isNil(record.headers) ? undefined : this._normalizeHeaders(record.headers);
        const message: IKafkaMessage = {
            topic,
            partition,
            offset: record.offset,
            key: record.key,
            content: record.value,
            properties: { headers, timestamp: record.timestamp }
        };
        await this._handleMessage(message, (): Promise<void> => this._commitCallback(client, payload));
    }

    /**
     * 返回消息是否进入本组的消费流程，并在退出时提交 offset
     */
    private async _handleMessage(message: IKafkaMessage, commit: () => Promise<void>): Promise<boolean> {
        try {
            const retryGroupId = parseHeader(message, RETRY_GROUP_ID_HEADER);
            // 指定消费组，不指定则所有消费者组都处理该消息
            if (!isNil(retryGroupId) && retryGroupId !== this._options.groupId) {
                return false;
            }
            if (this._options.retryMethod === RetryMethod.republish) {
                await this._handleWithRepublish(message);
            } else {
                try {
                    await this._handleWithRetry(message);
                } catch (err) {
                    this._error(err, message, 'process');
                }
            }
            return true;
        } finally {
            await this._ack(message, commit);
        }
    }

    /**
     * 等待客户端提交 offset，提交错误单独上报
     */
    private async _ack(message: IKafkaMessage, commit: () => Promise<void>): Promise<void> {
        try {
            await commit();
        } catch (err) {
            this._error(err, message, 'commit');
            throw err;
        }
    }

    /**
     * 通过 KafkaJS 提交回调记录的下一条 offset
     */
    private async _commitCallback(client: TCallbackConsumer, payload: KafkaJS.EachMessagePayload): Promise<void> {
        const { topic, partition, message: { offset, leaderEpoch } } = payload;
        const nextOffset = BigInt(offset) + 1n;
        if (nextOffset > BigInt(Number.MAX_SAFE_INTEGER)) {
            throw new RangeError('Kafka returned an offset outside the range of the underlying client.');
        }
        await client.commitOffsets([{
            topic,
            partition,
            offset: nextOffset.toString(),
            ...(isNil(leaderEpoch) ? {} : { leaderEpoch })
        }]);
    }

    /**
     * 执行单次业务处理并记录耗时
     */
    private async _run(message: IKafkaMessage): Promise<void> {
        const startTime = Date.now();
        this.emit(ConsumerEvents.run, message);
        await this._options.onMessage(message);
        message.duration = Date.now() - startTime;
    }

    /**
     * 通知业务任务执行完成，单独记录监听器异常
     */
    private _notifyFinish(message: IKafkaMessage): void {
        try {
            this.emit(ConsumerEvents.finish, message, this.topic);
        } catch (err) {
            Logger.error('Kafka consumer finish listener failed.', { error: this._getError(err) });
        }
    }

    /**
     * 使用与 RabbitMQ 一致的退避策略在本地重试
     */
    private async _handleWithRetry(message: IKafkaMessage): Promise<void> {
        let lastError: Error | undefined;
        await retry(async (_bail, attempt): Promise<void> => {
            try {
                if (!isNil(lastError)) {
                    this.emit(ConsumerEvents.retry, lastError, message, attempt);
                }
                await this._run(message);
            } catch (err) {
                throw this._getError(err);
            }
        }, {
            // async-retry 的 retries 只计算首次失败后允许的重试次数
            retries: this._options.retryTimes - 1,
            minTimeout: this._options.retryDelay,
            randomize: false,
            onRetry: (err): void => {
                lastError = this._getError(err);
            }
        });
        this._notifyFinish(message);
    }

    /**
     * 执行一次业务处理，失败后重投
     * 按消息重复处理次数和首次投递时间决定是否重投
     */
    private async _handleWithRepublish(message: IKafkaMessage): Promise<void> {
        const { topic, partition, key, content, properties } = message;
        const { retryTimes, retryDelay, timeout } = this._options;
        const republishCount = parseHeader(message, REPUBLISH_COUNT_HEADER);
        const publishTime = parseHeader(message, PUBLISH_TIME_HEADER);
        const hasPublishTime = !isNil(publishTime);
        const deadline = timeout > 0 && hasPublishTime ? publishTime + timeout : Infinity;
        try {
            await this._run(message);
        } catch (err) {
            if (
                isNil(republishCount) ||
                republishCount >= retryTimes - 1 ||
                Date.now() + retryDelay >= deadline
            ) {
                this._error(err, message, 'process');
                return;
            }
            if (retryDelay > 0) {
                await sleep(retryDelay);
            }
            if (Date.now() >= deadline) {
                this._error(err, message, 'process');
                return;
            }
            try {
                const nextRepublishCount = republishCount + 1;
                this.emit(ConsumerEvents.retry, this._getError(err), message, nextRepublishCount + 1);
                await this._connector.publish({
                    topic,
                    messages: [{
                        partition,
                        key,
                        value: content,
                        headers: {
                            ...properties.headers,
                            ...(hasPublishTime ? { [PUBLISH_TIME_HEADER]: publishTime.toString() } : {}),
                            [REPUBLISH_COUNT_HEADER]: nextRepublishCount.toString(),
                            [RETRY_GROUP_ID_HEADER]: this._options.groupId
                        }
                    }]
                });
            } catch (publishError) {
                this._error(publishError, message, 'republish');
                throw publishError;
            }
            return;
        }
        this._notifyFinish(message);
    }

    /**
     * 按拉取顺序处理并提交，任一提交失败时结束当前批次
     */
    private async _consumeMessages(client: TPullConsumer, maxMessages: number): Promise<IKafkaMessage[]> {
        const revocations = this._revocations;
        const records = await this._fetchMessages(client, maxMessages);
        const messages: IKafkaMessage[] = [];
        try {
            for (const record of records) {
                this._checkRevocation(revocations);
                const message = this._getPullMessage(record);
                const handled = await this._handleMessage(message, (): Promise<void> => this._commitPull(client, record, revocations));
                if (handled) {
                    messages.push(message);
                }
            }
        } catch (err) {
            // 批次中途失败后，需要重新连接才能从最后提交的位置继续
            if (this._status === ConsumerStatus.connected) {
                this._status = ConsumerStatus.invalid;
            }
            throw err;
        }
        return messages;
    }

    /**
     * 从拉取客户端获取一批原始消息
     */
    private async _fetchMessages(client: TPullConsumer, maxMessages: number): Promise<RdKafka.Message[]> {
        return await new Promise<RdKafka.Message[]>((resolve, reject): void => {
            client.consume(maxMessages, (err, messages): void => {
                if (isNil(err)) {
                    resolve(messages);
                } else {
                    reject(err);
                }
            });
        });
    }

    /**
     * 将原生消费结果转换为共用的消息结构
     */
    private _getPullMessage(record: RdKafka.Message): IKafkaMessage {
        const { topic, partition, offset, key, value, headers, timestamp } = record;
        return {
            topic,
            partition,
            offset: offset.toString(),
            key: isNil(key) ? null : (Buffer.isBuffer(key) ? key : Buffer.from(key)),
            content: value,
            properties: {
                ...(isNil(headers) ? {} : { headers: this._readHeaders(headers) }),
                ...(isNil(timestamp) ? {} : { timestamp: timestamp.toString() })
            }
        };
    }

    /**
     * 将原生 header 列表转换为键值形式，保留同名业务 header
     */
    private _readHeaders(headers: RdKafka.MessageHeader[]): IKafkaHeaders {
        const result: KafkaJS.IHeaders = Object.create(null);
        for (const header of headers) {
            for (const [name, value] of Object.entries(header)) {
                const previous = result[name];
                if (isNil(previous)) {
                    result[name] = value;
                } else if (Array.isArray(previous)) {
                    previous.push(value);
                } else {
                    result[name] = [previous, value];
                }
            }
        }
        return this._normalizeHeaders(result);
    }

    /**
     * 保留 header 取最后一个值并转为字符串，空值按缺省处理
     */
    private _normalizeHeaders(headers: KafkaJS.IHeaders): IKafkaHeaders {
        const normalized: IKafkaHeaders = { ...headers };
        for (const name of KAFKA_METADATA_HEADERS) {
            const rawValue = headers[name];
            const value = (Array.isArray(rawValue) ? rawValue.at(-1) : rawValue)?.toString();
            if (isNil(value) || value.length === 0) {
                delete normalized[name];
            } else {
                normalized[name] = value;
            }
        }
        return normalized;
    }

    /**
     * 等待 broker 确认主动拉取记录的下一条 offset
     */
    private async _commitPull(client: TPullConsumer, record: RdKafka.Message, revocations: number): Promise<void> {
        this._checkRevocation(revocations);
        const { topic, partition, offset, leaderEpoch } = record;
        const nextOffset = offset + 1;
        if (!Number.isSafeInteger(nextOffset)) {
            throw new RangeError('Kafka returned an offset outside the range of the native pull client.');
        }
        return await new Promise<void>((resolve, reject): void => {
            client.commitCb([{
                topic,
                partition,
                offset: nextOffset,
                ...(isNil(leaderEpoch) ? {} : { leaderEpoch })
            }], (err): void => {
                if (isNil(err)) {
                    resolve();
                } else {
                    reject(err);
                }
            });
        });
    }

    /**
     * 检查本批拉取开始后是否发生分区撤销
     */
    private _checkRevocation(revocations: number): void {
        if (revocations !== this._revocations) {
            throw new Error('Kafka assignment changed during consumption. Stop and restart the consumer before consuming again.');
        }
    }

    /**
     * ============== 错误处理 ==============
     */

    /**
     * 上报消费错误，避免事件监听器的异常改变 offset 提交结果
     */
    private _error(err: unknown, message: IKafkaMessage, phase: TConsumerErrorPhase): void {
        const error = this._getError(err);
        try {
            if (this.listenerCount(ConsumerEvents.error) > 0) {
                this.emit(ConsumerEvents.error, error, message, phase);
            } else {
                Logger.error(`Kafka consumer ${ phase } failed.`, { error });
            }
        } catch (listenerError) {
            Logger.error('Kafka consumer error listener failed.', { error: listenerError, cause: error });
        }
    }

    /**
     * 将业务抛出的值转换成 async-retry 可处理的 Error
     */
    private _getError(err: unknown): Error {
        if (err instanceof Error) {
            return err;
        }
        return new Error(isNil(err) ? 'Kafka consumer failed.' : String(err));
    }
}

/**
 * 创建指定 topic 的消费者
 */
export const topicConsumerFactory = (
    connector: KafkaConnector,
    options: IConsumerConfig
): KafkaConsumer => new KafkaConsumer(connector, options);
