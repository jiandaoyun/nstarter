/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import type { KafkaJS } from '@confluentinc/kafka-javascript';
import { EventEmitter } from 'node:events';
import { isNil, isString } from 'nstarter-utils';

import { ProducerEvents, PUBLISH_TIME_HEADER } from '../constants.js';
import type { IProduceOptions, IProducerConfig, KafkaTopic, TKafkaContent } from '../types.js';
import type { KafkaConnector } from './connector.js';

/** 生产事件 */
export declare interface KafkaProducer {
    on: (event: ProducerEvents.publish, listener: (content: TKafkaContent, options: IProduceOptions) => void) => this;
}

/**
 * Kafka 生产者
 * 绑定单个 topic
 */
export class KafkaProducer extends EventEmitter {
    private readonly _connector: KafkaConnector;
    private readonly _options: IProducerConfig;

    /**
     * 保存 topic 与默认生产参数
     * @param connector - 生产者共用的 Kafka 连接器
     * @param options - 目标 topic 和默认发送参数
     */
    constructor(connector: KafkaConnector, options: IProducerConfig) {
        super();
        this._connector = connector;
        this._options = options;
    }

    /**
     * 获取生产者关联的 topic
     */
    public get topic(): KafkaTopic {
        return this._options.topic;
    }

    /**
     * 建立生产连接
     */
    public async setup(): Promise<void> {
        await this._connector.connectProducer();
    }

    /**
     * 合并单条发送参数，发出发布事件并等待客户端返回发送结果
     * @param content - 字符串或 Buffer 格式的消息内容
     * @param produceOptions - 单条消息参数，省略时沿用生产者配置
     * @returns 客户端确认的投递元数据
     */
    public async publish(content: TKafkaContent, produceOptions: IProduceOptions = {}): Promise<KafkaJS.RecordMetadata[]> {
        if (isNil(content)) {
            throw new TypeError('Kafka message content must not be null or undefined.');
        }
        const options = this._getProduceOptions(produceOptions);
        const value = this._encode(content);
        const record = {
            topic: this._options.topic.name,
            messages: [{
                ...options,
                value
            }]
        };
        return await this._connector.publish(record, () => {
            this.emit(ProducerEvents.publish, content, options);
        });
    }

    /**
     * 组装投递前的配置
     * @param options - 单条消息参数，空对象表示使用默认配置
     */
    private _getProduceOptions(options: IProduceOptions): IProduceOptions {
        const partition = options.partition ?? this._options.partition;
        if (!isNil(partition) && (!Number.isSafeInteger(partition) || partition < 0)) {
            throw new RangeError('Kafka partition must be a non-negative integer.');
        }
        const key = options.key ?? this._options.key;
        const headers = {
            ...this._options.headers,
            ...options.headers,
            [PUBLISH_TIME_HEADER]: Date.now().toString()
        };
        const merged = {
            key,
            headers
        };
        if (isNil(partition)) {
            return merged;
        }
        return {
            ...merged,
            partition
        };
    }

    /**
     * 应用可选的自定义编码，将字符串转为 Buffer，并保留 Buffer 和 null
     * @param content - 发送方提供的消息内容
     */
    private _encode(content: TKafkaContent): Buffer | null {
        const value = isNil(this._options.encoder) ? content : this._options.encoder(content);
        if (value === null) {
            return null;
        }
        if (Buffer.isBuffer(value)) {
            return value;
        }
        if (isString(value)) {
            return Buffer.from(value);
        }
        throw new TypeError('Kafka content must be a string or Buffer.');
    }
}

/**
 * 创建指定 topic 的生产者
 * @param connector - 生产者共用的 Kafka 连接器
 * @param options - 目标 topic 和默认发送参数
 */
export const topicProducerFactory = (
    connector: KafkaConnector,
    options: IProducerConfig
): KafkaProducer => new KafkaProducer(connector, options);
