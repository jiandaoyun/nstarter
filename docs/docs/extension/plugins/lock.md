---
title: "nstarter-lock"
---

# 分布式锁与信号量

`nstarter-lock` 0.5.x 需要 ioredis 6.1.0 或更高的 6.x 版本，以及 Redis 6.2 或更高版本。以下示例复用 [Redis 连接器](./redis.md) 的客户端。

```bash
npm install nstarter-lock@^0.5.0 nstarter-redis@^0.5.0 ioredis@^6.1.0
```

## 互斥访问

在应用启动时将已就绪的客户端传给 `init()`。各个工作进程对同一资源使用相同的键。`LockGuard` 获锁后执行回调，在回调返回或抛出异常时释放锁。

```typescript
import { DistributedLock, init, LockGuard } from 'nstarter-lock';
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
    init(client);

    const lock = new DistributedLock('report:daily');
    await LockGuard
        .withLock(lock)
        .run(async () => {
            await client.incr('report:daily:runs');
        });
} finally {
    connector.disconnect();
}
```

## 选择资源类型

| 类型 | 适用场景 |
| --- | --- |
| `DistributedLock(key)` | 同一时刻只允许一个持有者访问资源 |
| `DistributedSemaphore(key, limit)` | 最多允许 `limit` 个持有者并发访问。所有参与者应使用相同的键和上限 |

信号量也可传给 `LockGuard.withLock()`。如需自行管理生命周期，先检查 `await resource.tryAcquire()` 的结果，仅在获得资源后进入临界区，并在 `finally` 中执行 `await resource.release()`。
