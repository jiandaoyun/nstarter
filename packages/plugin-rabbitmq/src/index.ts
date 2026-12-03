export type { AmqpConnectionManager } from 'amqp-connection-manager';

export { AmqpConnector } from './lib/connector.js';
export { type IQueueConfig, RabbitMqQueue, queueFactory } from './lib/rabbitmq.queue.js';
export { RabbitMqProducer, queueProducerFactory } from './lib/rabbitmq.producer.js';
export { RabbitMqConsumer, queueConsumerFactory, startQueueConsumers, stopQueueConsumers } from './lib/rabbitmq.consumer.js';

export * from './constants.js';
export * from './types.js';
