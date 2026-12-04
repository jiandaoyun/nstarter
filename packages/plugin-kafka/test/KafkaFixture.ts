/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * 提供测试用 Kafka broker 和消费组 offset 操作。
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import ConfluentKafka from '@confluentinc/kafka-javascript';
import type { RdKafka } from '@confluentinc/kafka-javascript';
import { promisify } from 'node:util';
import { ConsumerMode, kafkaConnectorFactory } from 'nstarter-kafka';
import type { KafkaConnector, KafkaTopic } from 'nstarter-kafka';

export type TKafkaFixture = {
    readonly connector: KafkaConnector;
    readonly close: () => Promise<void>;
};

/**
 * 获得本地模拟 broker 的连接
 */
export async function startKafkaFixture(): Promise<TKafkaFixture> {
    const config: RdKafka.ProducerGlobalConfig & { 'test.mock.num.brokers': number } = {
        // 开启一个测试 broker，详见 https://github.com/confluentinc/librdkafka/blob/v2.16.0/src/rdkafka_mock.h#L45-L63
        'test.mock.num.brokers': 1,
        log_level: 0
    };
    // 通过一个临时客户端建立连接，以获取 broker 信息
    const tempProducer = new ConfluentKafka.RdKafka.Producer(config);
    const connect = promisify<RdKafka.Metadata>((callback): void => {
        tempProducer.connect({ timeout: 3000 }, callback);
    });
    const disconnect = promisify((callback): void => {
        tempProducer.disconnect(callback);
    });
    try {
        const { brokers } = await connect();
        const client: RdKafka.ConsumerGlobalConfig = {
            log_level: 0,
            // 模拟 broker 在成员离组后按会话超时安排重平衡，保持等待短于测试的拉取超时。
            'session.timeout.ms': 4000,
            'heartbeat.interval.ms': 500
        };
        const connector = kafkaConnectorFactory({ brokers, client });
        return {
            connector,
            /**
             * 关闭生产连接并释放模拟 broker
             */
            async close(): Promise<void> {
                try {
                    await connector.disconnectProducer();
                } finally {
                    await disconnect();
                }
            }
        };
    } catch (error) {
        if (tempProducer.isConnected()) {
            await disconnect();
        }
        throw error;
    }
}

/**
 * 设置消费组的起始 offset，使消费者可以重新读取已投递的测试消息
 */
export async function seedGroupOffset(connector: KafkaConnector, topic: KafkaTopic, groupId: string): Promise<void> {
    const client = connector.createCallbackConsumer({ mode: ConsumerMode.callback, groupId, onMessage: (): void => {} });
    await client.connect();
    try {
        await client.commitOffsets([{ topic: topic.name, partition: 0, offset: '0' }]);
    } finally {
        await client.disconnect();
    }
}

/**
 * 查询消费组已提交的 offset 位置
 */
export async function readGroupOffset(connector: KafkaConnector, topic: KafkaTopic, groupId: string): Promise<number> {
    const client = connector.createPullConsumer({ mode: ConsumerMode.pull, groupId, onMessage: (): void => {} });
    await promisify<RdKafka.Metadata>((callback): void => {
        client.connect({ timeout: 3000 }, callback);
    })();
    try {
        const committed = promisify<RdKafka.TopicPartitionOffset[]>((callback): void => {
            client.committed([{ topic: topic.name, partition: 0 }], 3000, callback);
        });
        const [partition] = await committed();
        return partition.offset;
    } finally {
        await promisify((callback): void => { client.disconnect(callback); })();
    }
}
