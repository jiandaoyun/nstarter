---
title: "nstarter-rabbitmq"
---

# RabbitMQ 队列

## 使用说明

### AMQP 连接

```typescript
import { AmqpConnector } from 'nstarter-rabbitmq';

export const amqp = new AmqpConnector({
    brokers: [
        {
            host: '127.0.0.1',
            port: 5672
        }
    ],
    protocol: "amqp",
    user: 'guest',
    password: 'guest',
    heartbeatInterval: 60,
    reconnectInterval: 1
});
await amqp.connect();
```

- `heartbeatInterval` 以秒为单位。示例请求 60 秒的心跳间隔，显式设置为 `0` 会关闭心跳。
- `reconnectInterval` 是断线后尝试重连的间隔，单位为秒。

### 队列启动

```typescript
import { type IQueueConfig, queueFactory } from 'nstarter-rabbitmq';
import { amqp } from "./amqp.js";

export interface IDemoMessage {
    value: string;
}

// 队列配置
const queueConfig: IQueueConfig = {
    name: 'demo:normal',
    prefetch: 2,
    maxLength: 10000
};

export const demo_queue = queueFactory<IDemoMessage>(amqp.connection, queueConfig);
```

### 生产者，向队列发消息

```typescript
import { queueProducerFactory } from 'nstarter-rabbitmq';
import { demo_queue, type IDemoMessage } from './queue.js';

export const producer = queueProducerFactory<IDemoMessage>(demo_queue, {
    pushRetryTimes: 3,
    pushRetryDelay: 1000
});

await producer.setup();
await producer.publish({
    value: 'demo:normal'
});
```

### 消费者，向队列订阅消息

```typescript
import { ConsumerEvents, type IConsumerConfig, queueConsumerFactory, RetryMethod, startQueueConsumers } from 'nstarter-rabbitmq';
import { demo_queue, type IDemoMessage } from './queue.js';

const consumerConfig: IConsumerConfig<IDemoMessage> = {
    retryMethod: RetryMethod.retry,
    retryTimes: 2,
    timeout: 10000, // 10s
    run: async (message): Promise<void> => {
        const demoMessage: IDemoMessage = message.content;
        console.log(demoMessage);
    }
};

export const consumer = queueConsumerFactory<IDemoMessage>(demo_queue, consumerConfig);

consumer.on(ConsumerEvents.retry, (error, message, attempt) => {
    console.warn('本地消费重试', attempt, message.content, error);
});

// 注册队列消费者
consumer.register();
// 启动队列消费者
await startQueueConsumers();
```

在本地重试模式下，首次处理计为第 1 次。第 2 次尝试开始前触发 `retry` 事件，参数依次为上一次处理抛出的异常、当前消息和本次尝试序号。

### `RabbitMqQueue`
| 参数名 | 类型 | 参数说明 |
| :-- | :-- | :-- |
| amqp | AmqpConnectionManager | RabbitMQ 链接管理 |
| queue | IQueueConfig | 队列配置 |

#### `RabbitMqQueue#waitForSetup(): Promise<void>`
等待链接初始化完成。

#### `RabbitMqQueue#close(): Promise<void>`
关闭链接。

#### `RabbitMqQueue#subscribe(messageHandler: IMessageHandler<T>, options: Consume): Promise<void>`
Push 模式，客户端订阅队列消息，消息由服务端“推送”给客户端。

| 参数名 | 类型 | 参数说明 |
| :-- | :-- | :-- |
| `messageHandler` | `IMessageHandler<T>` | 消息处理逻辑 |
| `options` | object | 参数配置 |
| `options.exclusive` | boolean | 是否启用匿名队列订阅，服务端分配一个匿名队列，断开链接后自动删除 |

#### `RabbitMqQueue#publish(content, context, options): Promise<void>`
Confirm 模式，将消息内容发送到 RabbitMQ 中的 Exchange，确保消息准确被添加到队列，且持久化保存后返回。消息分发规则由 `routingKey` 和 `exchange` 规则确定。

| 参数名 | 类型 | 参数说明 |
| :-- | :-- | :-- |
| `content` | `any` | 消息内容 |
| `context` | `IQueueContext<C> \| undefined` | 消息上下文，直接发送消息内容时传 `undefined` |
| `options` | `Options.Publish` | AMQP 发布选项 |

#### `RabbitMqQueue#ack(message: IQueueMessage<T>, allUpTo?: boolean): Promise<void>`
确认消息消费，RabbitMQ 会将对应的消息删除。`allUpTo` 为 `true`，会将该消息之前的所有消息均 ack 掉。

#### `RabbitMqQueue#nack(message: IQueueMessage<T>, allUpTo?: boolean, requeue?: boolean): Promise<void>`
RabbitMQ 会“拿回”该消息的。`requeue` 为 `true` 会重新将该消息放回队列，否则丢弃该消息。

### `RabbitMqProducer`
| 参数名 | 类型 | 参数说明 |
| :-- | :-- | :-- |
| `queue` | `RabbitMqQueue<T>` | 队列对象 |
| `options` | `IProducerConfig<T>` | 消息参数 |
| `options.headers` | `IProduceHeaders` | 消息生产者 `headers` |
| `options.priority` | `Priority` | 消息优先级，高优先级先分发消费 |
| `options.pushRetryTimes` | `number` | 最大发送尝试次数（含首次） |
| `options.pushRetryDelay` | `number` | 发送失败后的本地重试间隔（毫秒） |

#### `RabbitMqProducer#setup(): Promise<void>`
队列生产者启动方法。

#### `RabbitMqProducer#publish(content: IQueuePayload<T>, context?: IQueueContext<C>): Promise<void>`
此方法带本地重试机制。

### `RabbitMqConsumer`
| 参数名 | 类型 | 参数说明 |
| :-- | :-- | :-- |
| `queue` | `RabbitMqQueue<T>` | 队列对象 |
| `options` | `IConsumerConfig<T>` | 消费者参数 |
| `options.retryTimes` | `number` | 本地重试和重新发布模式的最大消费尝试次数，含首次。例如设为 `3` 时，失败后最多再试 2 次 |
| `options.retryDelay` | `number` | 单位为毫秒。本地重试以此为初始间隔，随后逐次翻倍；重新发布则每次等待配置的时长 |
| `options.retryMethod` | `RetryMethod` | 重试策略，RetryMethod.retry 本地重试，`RetryMethod.republish` 重新发布到队列 |
| `options.timeout` | `number` | 消息消费超时时间，从消息生产开始算，`republish` 会刷新时间 |
| `options.run()` | `(message: IQueueMessage<T>): Promise<void>` | 消息消费逻辑 |

#### `RabbitMqConsumer#start(): Promise<void>`
启动消费者, 执行任务订阅。

#### `RabbitMqConsumer#stop(): Promise<void>`
停止消费者执行。
