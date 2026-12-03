# nstarter-kafka

- 使用 `@confluentinc/kafka-javascript` 生产和消费 Kafka 消息
- 通过 `KafkaTopic` 声明 topic
- 生产者强制开启自动创建 topic，需要 broker 也开启 `auto.create.topics.enable`

## 连接

- Kafka 连接支持 `sasl` 和 `reconnectInterval`
  - 提供 `sasl.username` 和 `sasl.password` 时，认证机制默认使用 `PLAIN`，传输协议默认使用 `sasl_ssl`
  - 可以分别通过 `sasl.mechanism` 和 `client['security.protocol']` 修改认证协议
  - `client` 也可传入其他 librdkafka 连接参数，例如 `ssl.ca.location`
- 连接器在初始化时创建生产客户端，使用同一连接器的生产者共享该客户端

## 生产

```typescript
import { kafkaConnectorFactory, ProducerEvents, topicProducerFactory } from 'nstarter-kafka';
import type { KafkaTopic } from 'nstarter-kafka';

const connector = kafkaConnectorFactory({
    brokers: [{
        host: 'localhost',
        port: 9092
    }],
    clientId: 'demoId'
});
const topic: KafkaTopic = {
    name: 'demo-topic'
};
const producer = topicProducerFactory(connector, {
    topic
});

producer.on(ProducerEvents.publish, (content, options) => {
    console.log('publish message', options.key, content);
});

await producer.setup();
try {
    await producer.publish('demo message', {
        partition: 0,
        key: 'demo-key'
    });
} finally {
    await connector.disconnectProducer();
}
```

- 生产者配置和单条消息的 `key` 可使用字符串，也可以省略
- 单条消息省略 `key` 时使用生产者配置的默认 key，没有默认 key 则按无 key 投递
- header 支持配置 `x-retry-group-id` 指定消费者组，不指定则所有消费者组都会处理该消息
- `publish()` 接收字符串或 `Buffer`。调用方可先自定义编码(如 Json)，直接传入 `null` 或 `undefined` 会报错

## 消费者
- 可设置失败处理，默认原地重试消费
- 重投副本发回原 topic，并通过 `x-retry-group-id` 标记目标消费者组。`nstarter-kafka` 的其他组会跳过该副本的业务处理并提交 offset
- `x-retry-group-id`、`x-retry-times` 和 `x-publish-time` 使用可选字符串。消费时空值按缺省处理，同名保留 header 取最后一个值
- 区分回调 callback 和主动拉取 pull 两种消费方式
  - 回调类似 nstarter-rabbitmq 的写法，内部由 @confluentinc/kafka-javascript 完成轮询拉取消息，本质上还是 pull 拉模型
  - 主动拉取则由业务方自己定制消费策略，可进一步控制消费速率

### 回调消费

```typescript
import { ConsumerEvents, ConsumerMode, RetryMethod, topicConsumerFactory } from 'nstarter-kafka';

const consumer = topicConsumerFactory(connector, {
    topic,
    mode: ConsumerMode.callback,
    groupId: 'demo-callback',
    retryMethod: RetryMethod.retry,
    retryTimes: 3,
    retryDelay: 1000,
    onMessage: async (message) => {
        console.log(message.offset, message.content?.toString());
    }
});

consumer.on(ConsumerEvents.error, (err, message, phase) => {
    console.error(phase, message.offset, err);
});
await consumer.start();
// 应用关闭时调用 await consumer.stop()。
```

### 主动拉取消息消费

```typescript
import { ConsumerMode, topicConsumerFactory } from 'nstarter-kafka';

const consumer = topicConsumerFactory(connector, {
    topic,
    mode: ConsumerMode.pull,
    groupId: 'demo-pull',
    pollTimeout: 1000,
    onMessage: async (message) => {
        console.log(message.offset, message.content?.toString());
    }
});

await consumer.start();
try {
    await consumer.consumeMessages(10);
} finally {
    await consumer.stop();
}
```

- 每个实例同一时间只执行一个 `consumeMessages()`。每批拉取条数须为 1 到 512 的整数，默认 1 条，逐条执行 `onMessage`
- 返回本批进入消费流程且已提交 offset 的消息。本批没有可处理的消息时返回空数组。重投失败时，本批会抛出错误，需要停止并重新启动消费者，从已提交的 offset 继续拉取

## 测试
- 在 nstarter 项目根目录运行 `npm run test --workspace nstarter-kafka`
