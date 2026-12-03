# nstarter-kafka

使用 `@confluentinc/kafka-javascript` 生产和消费 Kafka 消息。

通过 `KafkaTopic` 声明 topic。生产者强制开启自动创建 topic，broker 也需开启 `auto.create.topics.enable`。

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

- 生产者配置和单条消息的 `key` 可使用字符串，也可以省略。单条消息省略 `key` 时使用生产者配置的默认 key，没有默认 key 则按无 key 投递

- `publish()` 接收字符串或 `Buffer`。调用方可先做 JSON 编码，直接传入 `null` 或 `undefined` 会报错
