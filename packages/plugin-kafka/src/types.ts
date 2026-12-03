/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import type { KafkaJS, RdKafka } from '@confluentinc/kafka-javascript';
import type { KAFKA_METADATA_HEADERS, RetryMethod } from './constants.js';
import { PUBLISH_TIME_HEADER, REPUBLISH_COUNT_HEADER, RETRY_GROUP_ID_HEADER } from './constants.js';

/**
 * ============== Connector 配置 ==============
 */

/** Kafka 连接配置，时间单位为毫秒 */
export interface KafkaConfig {
    readonly brokers: readonly {
        readonly host: string,
        readonly port?: number
    }[];
    readonly clientId?: string;
    readonly sasl?: {
        readonly username: string,
        readonly password: string
    } & ({
        readonly mechanism: 'PLAIN' | 'SCRAM-SHA-256' | 'SCRAM-SHA-512'
    } | {
        readonly mechanism?: never
    });
    readonly reconnectInterval?: number;
    readonly client?: RdKafka.GlobalConfig;
    readonly producer?: TProducerClientConfig;
}

/**
 * ============== Message 与 Header ==============
 */

/** 项目级 topic 配置 */
export interface KafkaTopic {
    readonly name: string;
}

export type TKafkaContent = string | Buffer;
export type IKafkaHeaders = KafkaJS.IHeaders & Partial<Record<(typeof KAFKA_METADATA_HEADERS)[number], string>>;

/** 消费者接受的消息结构 */
export interface IKafkaMessage {
    readonly topic: string;
    readonly partition: number;
    readonly offset: string;
    readonly key: Buffer | null;
    readonly content: Buffer | null;
    readonly properties: {
        readonly headers?: IKafkaHeaders,
        readonly timestamp?: string
    };
    duration?: number;
}

export type TParseHeader =
    ((message: IKafkaMessage, name: typeof RETRY_GROUP_ID_HEADER) => string | undefined) &
    ((
        message: IKafkaMessage,
        name: typeof REPUBLISH_COUNT_HEADER | typeof PUBLISH_TIME_HEADER
    ) => number | undefined);

/**
 * 按 header 名解析消费策略所需的值
 */
export const parseHeader = ((
    message: IKafkaMessage,
    name: (typeof KAFKA_METADATA_HEADERS)[number]
): string | number | undefined => {
    const value = message.properties.headers?.[name];
    switch (name) {
        case RETRY_GROUP_ID_HEADER:
            return value;
        case REPUBLISH_COUNT_HEADER: {
            const count = Number(value ?? 0);
            return Number.isSafeInteger(count) && count >= 0 ? count : undefined;
        }
        case PUBLISH_TIME_HEADER: {
            const headerTime = Number(value);
            const publishTime = Number.isSafeInteger(headerTime) && headerTime > 0
                ? headerTime
                : Number(message.properties.timestamp);
            return Number.isSafeInteger(publishTime) && publishTime > 0 ? publishTime : undefined;
        }
        default:
            return undefined;
    }
}) as TParseHeader;

/**
 * ============== Producer ==============
 */

export type TEncoder = (content?: TKafkaContent) => TKafkaContent | null;

/** 单条消息的生产参数 */
export interface IProduceOptions {
    readonly partition?: number;
    readonly key?: string;
    readonly headers?: IKafkaHeaders;
}

/** 生产者的默认发送参数 */
export interface IProducerConfig extends IProduceOptions {
    readonly topic: KafkaTopic;
    /** 按调用方提供的方式编码消息内容，返回 null 时发送 Kafka 空值消息 */
    readonly encoder?: TEncoder;
}

export type TProducerClientConfig = Omit<RdKafka.ProducerGlobalConfig, 'transactional.id' | 'transaction.timeout.ms'> &
    RdKafka.ProducerTopicConfig;

/** connector 中内部 producer 的生命周期状态 */
export const ProducerStatus = {
    idle: 'idle',
    connecting: 'connecting',
    connected: 'connected',
    closing: 'closing'
} as const;

export type TProducerStatus = (typeof ProducerStatus)[keyof typeof ProducerStatus];

/**
 * ============== Consumer ==============
 */

/**
 * Kafka 消费模式
 */
export enum ConsumerMode {
    callback = 'callback',
    pull = 'pull'
}

/** 消费者组配置 */
interface IBaseConsumerConfig {
    readonly groupId: string;
    readonly heartbeatInterval?: number;
    /** 消费失败后的处理策略，默认为本地重试 */
    readonly retryMethod?: RetryMethod;
    /** 业务处理的总尝试次数，包含首次处理 */
    readonly retryTimes?: number;
    /** 首次本地重试或每次重投前的等待时间，单位毫秒 */
    readonly retryDelay?: number;
    /** 从首次投递起允许重投的时间，单位毫秒，0 表示不限时 */
    readonly timeout?: number;
    readonly onMessage: (message: IKafkaMessage) => Promise<void> | void;
}

/** 回调消费配置 */
export interface ICallbackConsumerConfig extends IBaseConsumerConfig {
    readonly mode: ConsumerMode.callback;
    readonly partitionsConsumedConcurrently?: number;
}

/** 主动拉取消费配置 */
export interface IPullConsumerConfig extends IBaseConsumerConfig {
    readonly mode: ConsumerMode.pull;
    readonly pollTimeout?: number;
}

/** 创建消费者时传入的 topic 和模式配置 */
export type IConsumerConfig = (ICallbackConsumerConfig | IPullConsumerConfig) & {
    readonly topic: KafkaTopic
};

/** 消费者补齐默认值后使用的配置，retryTimes 仍表示总尝试次数 */
export type TConsumerOptions = IConsumerConfig & {
    readonly retryMethod: RetryMethod,
    readonly retryTimes: number,
    readonly retryDelay: number,
    readonly timeout: number
};

/** 回调与主动拉取客户端共用的底层消费配置 */
export type TConsumerClientConfig = Pick<KafkaJS.ConsumerConstructorConfig,
    'group.id' |
    'enable.auto.commit' |
    'allow.auto.create.topics' |
    'auto.offset.reset' |
    'heartbeat.interval.ms'
>;

/** Confluent 1.11 提供 commitCb，包内的类型声明尚未包含该方法 */
export type TPullConsumer = RdKafka.KafkaConsumer & {
    commitCb: (offsets: RdKafka.TopicPartitionOffset[], callback: (err: RdKafka.LibrdKafkaError | null) => void) => void
};
export type TCallbackConsumer = KafkaJS.Consumer;

/** 消费模式及其正在使用的客户端 */
export type TConsumerClient =
    { readonly mode: ConsumerMode.callback, readonly client: TCallbackConsumer } |
    { readonly mode: ConsumerMode.pull, readonly client: TPullConsumer };

/** 消费客户端的生命周期，invalid 表示主动拉取需要关闭并重新连接 */
export const ConsumerStatus = {
    idle: 'idle',
    connecting: 'connecting',
    connected: 'connected',
    invalid: 'invalid',
    closing: 'closing'
} as const;

export type TConsumerStatus = (typeof ConsumerStatus)[keyof typeof ConsumerStatus];

export type TConsumerErrorPhase = 'process' | 'republish' | 'commit';
