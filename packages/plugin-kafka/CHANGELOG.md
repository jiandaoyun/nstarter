# Changelog

## 0.1.0-alpha.1

* 首次预发布 Kafka 插件，基于 `@confluentinc/kafka-javascript` 1.11.0
* 提供 Kafka 连接器，支持多 broker、SASL 认证和重连间隔配置
* 支持按 topic 创建生产者，共享连接器的生产客户端，可设置消息 key、分区、headers 和编码器
* 支持创建回调消费和主动拉取两种消费者客户端
