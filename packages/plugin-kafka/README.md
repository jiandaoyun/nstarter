# nstarter-kafka

使用 `@confluentinc/kafka-javascript` 生产和消费 Kafka 消息。

## 连接

- Kafka 连接支持 `sasl` 和 `reconnectInterval`
  - 提供 `sasl.username` 和 `sasl.password` 时，认证机制默认使用 `PLAIN`，传输协议默认使用 `sasl_ssl`
  - 可以分别通过 `sasl.mechanism` 和 `client['security.protocol']` 修改认证协议
  - `client` 也可传入其他 librdkafka 连接参数，例如 `ssl.ca.location`

- 连接 connector 在初始化时创建内部 producer，使用同一连接器的生产者共享这个生产者客户端
