/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

/**
 * 消息生产事件
 */
export enum ProducerEvents {
    publish = 'publish'
}

/** Kafka broker 的默认端口 */
export const DEFAULT_BROKER_PORT = 9092;

/** 提供 SASL 凭据时的默认认证机制 */
export const DEFAULT_SASL_MECHANISM = 'PLAIN';

/** 主动拉取消息的默认超时时间，单位为毫秒 */
export const DEFAULT_POLL_TIMEOUT = 1000;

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
