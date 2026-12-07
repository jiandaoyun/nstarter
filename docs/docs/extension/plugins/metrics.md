---
title: "nstarter-metrics"
---

# Prometheus 指标

`nstarter-metrics` 0.5.x 使用 `@prometheus-io/client`，通过包入口提供 `Counter`、`Gauge`、`Histogram` 和 `Summary`。

```bash
npm install nstarter-metrics@^0.5.0
```

## 注册、记录与导出

在进程启动时创建一次指标。将指标注册到 `monitorRegistry`，业务代码和导出端点即可共用同一份采集结果。

```typescript
import { Counter, monitorRegistry } from 'nstarter-metrics';

const completed = new Counter<'route'>({
    name: 'report_requests_total',
    help: '已处理的报表请求数',
    labelNames: ['route'],
    registers: [monitorRegistry]
});

completed.inc({
    route: '/reports'
});

const output = await monitorRegistry.metrics();
console.log(output);
```

- `Counter<'route'>` 将标签名限定为 `route`。也可以省略显式泛型，让 TypeScript 从 `labelNames` 推断。
- 本例导出的一行样本为 `report_requests_total{route="/reports"} 1`。
- 在 Express 项目中，可将包导出的 `metricsView` 注册为处理函数，例如 `app.get('/metrics', metricsView)`。它会读取同一个注册表并设置响应的 `Content-Type`。
