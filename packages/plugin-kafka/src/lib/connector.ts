/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */
import type { KafkaJS, RdKafka } from '@confluentinc/kafka-javascript';
import ConfluentKafka from '@confluentinc/kafka-javascript';
import { hostname } from 'node:os';
import { isNil } from 'nstarter-utils';
import {
    DEFAULT_BROKER_PORT,
    DEFAULT_POLL_TIMEOUT,
    DEFAULT_PRODUCER_ACKS,
    DEFAULT_PRODUCER_BATCH_SIZE,
    DEFAULT_PRODUCER_IDEMPOTENCE,
    DEFAULT_PRODUCER_LINGER_MS,
    DEFAULT_PRODUCER_RETRIES,
    DEFAULT_PRODUCER_TIMEOUT_MS,
    DEFAULT_SASL_MECHANISM
} from '../constants.js';
import { ProducerStatus } from '../types.js';
import type {
    ICallbackConsumerConfig,
    IPullConsumerConfig,
    KafkaConfig,
    TCallbackConsumer,
    TConsumerClientConfig,
    TProducerClientConfig,
    TProducerStatus,
    TPullConsumer
} from '../types.js';

/**
 * Kafka 连接
 * 保存连接配置，创建生产者消费者客户端
 * 维护内部 kafkajs 生产者，使用同一个连接的对象可复用消息投递
 * 消费者需独立创建 kafkajs 消费者，以单独配置消费者组
 */
export class KafkaConnector {
    private readonly _config: RdKafka.GlobalConfig;
    private readonly _kafka: KafkaJS.Kafka;
    private readonly _producerConfig: TProducerClientConfig;
    // connector 内部生产者客户端
    private _producer: KafkaJS.Producer;
    private _producerStatus: TProducerStatus = ProducerStatus.idle;
    // 内部生产者的进行中的操作
    private _producerTask: Promise<void> = Promise.resolve();

    /**
     * 组装连接参数并创建连接器持有的生产客户端
     * @param config - 连接和生产配置，brokers 至少需要一个地址
     * @throws brokers 为空时抛出错误
     */
    constructor(config: KafkaConfig) {
        if (config.brokers.length === 0) {
            throw new Error('At least one Kafka broker is required.');
        }
        // 将主机和端口转换为 librdkafka 地址，IPv6 地址使用方括号
        const servers = config.brokers
            .map(({ host, port = DEFAULT_BROKER_PORT }) => {
                const address = host.includes(':') && !host.startsWith('[') ? `[${ host }]` : host;
                return `${ address }:${ port }`;
            })
            .join(',');
        this._config = {
            ...config.client,
            'bootstrap.servers': servers,
            'client.id': config.clientId ?? config.client?.['client.id'] ?? hostname()
        };
        if (!isNil(config.sasl)) {
            this._config['security.protocol'] ??= 'sasl_ssl';
            this._config['sasl.mechanism'] = config.sasl.mechanism ?? DEFAULT_SASL_MECHANISM;
            this._config['sasl.username'] = config.sasl.username;
            this._config['sasl.password'] = config.sasl.password;
        }
        if (!isNil(config.reconnectInterval)) {
            this._config['reconnect.backoff.ms'] = config.reconnectInterval;
        }
        this._kafka = new ConfluentKafka.KafkaJS.Kafka(this._config);
        this._producerConfig = {
            ...config.producer
        };
        this._producer = this._createProducer();
    }

    /**
     * 建立内部 producer 连接，等待已发起的连接操作
     */
    public async connectProducer(): Promise<void> {
        if (this._producerStatus === ProducerStatus.closing) {
            throw new Error('Kafka producer client is closing.');
        }
        if (this._producerStatus === ProducerStatus.idle) {
            this._producerStatus = ProducerStatus.connecting;
            this._producerTask = this._connectProducer();
        }
        await this._producerTask;
    }

    /**
     * 关闭内部 producer，并等待已发起的关闭操作
     */
    public async disconnectProducer(): Promise<void> {
        if (this._producerStatus === ProducerStatus.idle) {
            return;
        }
        if (this._producerStatus !== ProducerStatus.closing) {
            const connection = this._producerTask;
            this._producerStatus = ProducerStatus.closing;
            this._producerTask = this._disconnectProducer(connection);
        }
        await this._producerTask;
    }

    /**
     * 用内部 producer 发送消息，并在连接就绪后通知发送方
     * @param record - 目标 topic 与待发送消息
     * @param beforeSend - 可选的发送前回调，连接就绪后执行
     * @returns 客户端确认的投递元数据
     */
    public async publish(record: KafkaJS.ProducerRecord, beforeSend?: () => void): Promise<KafkaJS.RecordMetadata[]> {
        await this.connectProducer();
        if (this._producerStatus !== ProducerStatus.connected) {
            throw new Error('Kafka producer client is not connected.');
        }
        beforeSend?.();
        return await this._producer.send(record);
    }

    /**
     * 连接内部 producer，失败时尝试重置
     */
    private async _connectProducer(): Promise<void> {
        try {
            await this._producer.connect();
            if (this._producerStatus === ProducerStatus.connecting) {
                this._producerStatus = ProducerStatus.connected;
            }
        } catch (err) {
            if (this._producerStatus === ProducerStatus.connecting) {
                this._resetProducer();
            }
            throw err;
        }
    }

    /**
     * 等待当前连接操作结束再断开，并准备下次连接所需的实例
     * @param connection - 关闭前需要等待的连接任务
     */
    private async _disconnectProducer(connection: Promise<void>): Promise<void> {
        try {
            await connection;
            await this._producer.disconnect();
        } finally {
            this._resetProducer();
        }
    }

    /**
     * 用新实例替换已关闭或未能连接的内部生产者
     */
    private _resetProducer(): void {
        this._producer = this._createProducer();
        this._producerStatus = ProducerStatus.idle;
        this._producerTask = Promise.resolve();
    }

    /**
     * 应用默认生产配置并创建使用 Promise API 的客户端
     */
    private _createProducer(): KafkaJS.Producer {
        const {
            acks,
            retries,
            'linger.ms': linger,
            'batch.size': batchSize,
            'enable.idempotence': enableIdempotence,
            'message.timeout.ms': messageTimeout,
            'delivery.timeout.ms': deliveryTimeout,
            'queue.buffering.max.ms': queueBufferingTime,
            'request.required.acks': requiredAcks,
            'message.send.max.retries': maxRetries,
            // 避免进入 other
            'allow.auto.create.topics': _allowAutoCreateTopics,
            // 剩余配置
            ...otherProducerConfig
        } = this._producerConfig;
        return this._kafka.producer({
            // ISR 副本确认数
            acks: acks ?? requiredAcks ?? DEFAULT_PRODUCER_ACKS,
            // 限制首次投递失败后的重试次数
            retries: retries ?? maxRetries ?? DEFAULT_PRODUCER_RETRIES,
            ...otherProducerConfig,
            // 生产者开启自动创建 topic，broker 也需要开启才生效
            'allow.auto.create.topics': true,
            // 生产者幂等
            'enable.idempotence': enableIdempotence ?? DEFAULT_PRODUCER_IDEMPOTENCE,
            // 单个消息批次的大小
            'batch.size': batchSize ?? DEFAULT_PRODUCER_BATCH_SIZE,
            // 限制消息从入队到完成投递的总时间，包含重试
            'delivery.timeout.ms': deliveryTimeout ?? messageTimeout ?? DEFAULT_PRODUCER_TIMEOUT_MS,
            // 批次等待时间
            'linger.ms': linger ?? queueBufferingTime ?? DEFAULT_PRODUCER_LINGER_MS,
        });
    }

    /**
     * 创建支持 eachMessage 的消费者客户端
     * @param config - 消费者组及回调消费配置
     */
    public createCallbackConsumer(config: ICallbackConsumerConfig): TCallbackConsumer {
        const options = this._getConsumerConfig(config);
        return this._kafka.consumer(options);
    }

    /**
     * 创建支持按批次主动拉取的消费者客户端
     * @param config - 消费者组及拉取配置，省略 pollTimeout 时使用默认超时
     */
    public createPullConsumer(config: IPullConsumerConfig): TPullConsumer {
        const client = new ConfluentKafka.RdKafka.KafkaConsumer({
            ...this._config,
            ...this._getConsumerConfig(config),
            // 不使用自动提交，关闭 offset 自动记录
            'enable.auto.offset.store': false,
            rebalance_cb: true
        }) as TPullConsumer;
        const pollTimeout = config.pollTimeout ?? DEFAULT_POLL_TIMEOUT;
        client.setDefaultConsumeTimeout(pollTimeout);
        return client;
    }

    /**
     * 消费者组配置
     * @param config - 消费者组和可选的心跳间隔配置
     */
    private _getConsumerConfig(config: ICallbackConsumerConfig | IPullConsumerConfig): TConsumerClientConfig {
        const options: TConsumerClientConfig = {
            'group.id': config.groupId,
            'enable.auto.commit': false,
            'allow.auto.create.topics': false,
            'auto.offset.reset': 'latest'
        };
        if (!isNil(config.heartbeatInterval)) {
            options['heartbeat.interval.ms'] = config.heartbeatInterval;
        }
        return options;
    }
}

/**
 * 按连接配置创建 Kafka 连接器及其生产客户端
 * @param config - Kafka 连接和生产配置
 */
export const kafkaConnectorFactory = (config: KafkaConfig): KafkaConnector => new KafkaConnector(config);
