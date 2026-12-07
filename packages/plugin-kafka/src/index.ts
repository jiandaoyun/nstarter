/**
 * Copyright (c) 2015-2026, FineX, All Rights Reserved.
 * @author Tang.Tangerine
 * @date 2026/11/27
 */

export { KafkaConnector, kafkaConnectorFactory } from './lib/connector.js';
export { KafkaProducer, topicProducerFactory } from './lib/kafka.producer.js';
export { KafkaConsumer, topicConsumerFactory } from './lib/kafka.consumer.js';

export {
    ProducerEvents,
    ConsumerEvents,
    RetryMethod,
    DEFAULT_BROKER_PORT,
    DEFAULT_SASL_MECHANISM,
    DEFAULT_RETRY_TIMES,
    DEFAULT_RETRY_DELAY,
    DEFAULT_POLL_TIMEOUT
} from './constants.js';
export { ConsumerMode, ConsumerStatus, ProducerStatus, parseHeader } from './types.js';
export type * from './types.js';
