/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import type { KafkaJS, RdKafka } from '@confluentinc/kafka-javascript';

/** 项目级 topic 配置 */
export interface KafkaTopic {
    readonly name: string;
}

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
    } & (
        { readonly mechanism: 'PLAIN' | 'SCRAM-SHA-256' | 'SCRAM-SHA-512' } |
        { readonly mechanism?: never }
        );
    readonly reconnectInterval?: number;
    readonly client?: RdKafka.GlobalConfig;
    readonly producer?: TProducerClientConfig;
}

export type TKafkaContent = string | Buffer;
export type IKafkaHeaders = KafkaJS.IHeaders;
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
export type TProducerStatus = 'idle' | 'connecting' | 'connected' | 'closing';

/** 两种消费模式对外提供的消息结构 */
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

/** 消费者组配置，时间单位为毫秒 */
interface IBaseConsumerConfig {
    readonly groupId: string;
    readonly heartbeatInterval?: number;
    readonly retryTimes?: number;
    readonly retryDelay?: number;
    readonly onMessage: (message: IKafkaMessage) => Promise<void> | void;
}

/** 回调消费配置 */
export interface ICallbackConsumerConfig extends IBaseConsumerConfig {
    readonly mode: 'callback';
    readonly partitionsConsumedConcurrently?: number;
}

/** 主动拉取消费配置 */
export interface IPullConsumerConfig extends IBaseConsumerConfig {
    readonly mode: 'pull';
    readonly pollTimeout?: number;
}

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
