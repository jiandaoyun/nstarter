---
title: "nstarter-redis"
---

# Redis 连接

`RedisConnector` 使用 ioredis 6 管理单实例、哨兵或集群连接。服务端要求 Redis 6.2 或更高版本。

```bash
npm install nstarter-redis@^0.5.0
```

## 连接与关闭

以下示例显式建立连接，使用同一客户端执行命令，在工作结束后关闭连接。服务进程可在启动时创建连接器，在退出时调用 `disconnect()`。

```typescript
import { RedisConnector } from 'nstarter-redis';

const connector = new RedisConnector({
    host: '127.0.0.1',
    port: 6379,
    lazyConnect: true
});
connector.on('error', (error) => {
    console.error(error);
});

try {
    await connector.connect();
    const client = connector.getClient();
    console.log(await client.ping());
} finally {
    connector.disconnect();
}
```

- `lazyConnect: true` 延迟建连，可在订阅事件后调用 `connect()`。默认在创建客户端后开始连接。
- `ready` 表示客户端已就绪。服务就绪检查可读取 `connector.isReady()`。
- `getClient()` 返回底层客户端，可复用于[分布式锁](./lock.md)。

## 协议与拓扑

| 配置 | 使用场景 |
| --- | --- |
| `protocol: 2` | 默认使用 RESP2 |
| `protocol: 3` | 使用 RESP3。经过代理时，代理需支持 `HELLO 3` |
| `sentinels`、`name` | 哨兵模式。配置哨兵地址列表和受监控的主节点名称 |
| `isCluster: true`、`host`、`port` | 集群模式。通过给定的种子节点发现集群 |

启用 RESP3 后，连接器仍沿用 ioredis 的兼容返回类型。例如，`zscore()` 在成员存在时返回字符串。
