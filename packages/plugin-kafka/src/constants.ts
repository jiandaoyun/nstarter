/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

import ConfluentKafka from '@confluentinc/kafka-javascript';

/**
 * ============== 连接配置 ==============
 */

/** Kafka broker 的默认端口 */
export const DEFAULT_BROKER_PORT = 9092;

/** 提供 SASL 凭据时的默认认证机制 */
export const DEFAULT_SASL_MECHANISM = 'PLAIN';

/**
 * ============== 消息事件 ==============
 */

/**
 * 消息生产事件
 */
export enum ProducerEvents {
    publish = 'publish'
}

/**
 * 消息消费事件
 */
export enum ConsumerEvents {
    run = 'run',
    error = 'error',
    finish = 'finish',
    retry = 'retry'
}

/**
 * ============== 生产配置 ==============
 */

/** 生产消息默认等待所有同步副本确认，对应 acks=all */
export const DEFAULT_PRODUCER_ACKS = -1;

/** 生产者幂等开关，默认开启 */
export const DEFAULT_PRODUCER_IDEMPOTENCE = true;

/** 首次投递失败后允许的默认重试次数 */
export const DEFAULT_PRODUCER_RETRIES = 1;

/** 默认投递超时为 1 分钟 */
export const DEFAULT_PRODUCER_TIMEOUT_MS = 60_000;

/** 生产批次的默认大小上限，4096 KiB */
export const DEFAULT_PRODUCER_BATCH_SIZE = 4096 * 1024;

/** 批次生产消息默认等待时间 */
export const DEFAULT_PRODUCER_LINGER_MS = 5;

/**
 * ============== 消费配置 ==============
 */

/** 消费失败后的处理策略 */
export enum RetryMethod {
    retry = 'retry',
    republish = 'republish'
}

/** 消费消息的默认总尝试次数，包含首次执行 */
export const DEFAULT_RETRY_TIMES = 3;

/** 首次消费重试前的默认等待时间，单位为毫秒 */
export const DEFAULT_RETRY_DELAY = 500;

/** 主动拉取消息的默认超时时间，单位为毫秒 */
export const DEFAULT_POLL_TIMEOUT = 1000;

/** 主动拉取时单批允许的最大消息数 */
export const MAX_PULL_BATCH_SIZE = 512;

/**
 * 消费组再均衡时收回已分配分区的错误码，用于识别失效的分区
 */
export const REVOKE_PARTITIONS_CODE = ConfluentKafka.KafkaJS.ErrorCodes.ERR__REVOKE_PARTITIONS;

/**
 * ============== Header ==============
 */

/** 记录消息已经重新投递的次数 */
export const REPUBLISH_COUNT_HEADER = 'x-retry-times';

/** 记录重投消息的目标消费者组 */
export const RETRY_GROUP_ID_HEADER = 'x-retry-group-id';

/** 记录消息首次投递的毫秒时间戳 */
export const PUBLISH_TIME_HEADER = 'x-publish-time';

/** 插件使用字符串读写的消息头 */
export const KAFKA_METADATA_HEADERS = [REPUBLISH_COUNT_HEADER, RETRY_GROUP_ID_HEADER, PUBLISH_TIME_HEADER] as const;
