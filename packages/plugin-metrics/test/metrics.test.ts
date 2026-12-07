import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import type { Request, Response } from 'express';
import { metricsMonitor, metricsView, monitorRegistry, profiler } from 'nstarter-metrics';

it('metricsView: shared registry', async () => {
    const cjs: typeof import('nstarter-metrics') = createRequire(import.meta.url)('nstarter-metrics');
    assert.equal(cjs.monitorRegistry, monitorRegistry);
    assert.equal(cjs.metricsMonitor, metricsMonitor);

    const labels = { method: 'GET', status: 200, path: '/health' };
    cjs.metricsMonitor.recordRequest(labels, 7);
    metricsMonitor.recordRequest(labels, 5);

    const headers = new Map<string, string>();
    let body = '';
    const response = {
        set(name: string, value: string) { headers.set(name, value); },
        end(value: string) { body = value; }
    };
    await metricsView({} as Request, response as Response, assert.fail);
    assert.equal(headers.get('Content-Type'), monitorRegistry.contentType);
    assert.ok(body.includes('req_count_sum{method="GET",status="200",path="/health"} 2\n'));
    assert.ok(body.includes('req_time_sum{method="GET",status="200",path="/health"} 12\n'));
});

it('metricsMonitor: recordFunction', async () => {
    const labels = { class: 'Example', method: 'run' };
    metricsMonitor.recordFunction(labels, 4);
    metricsMonitor.recordFunction(labels, 6);
    const metrics = await monitorRegistry.getMetricsAsJSON();
    for (const [name, value] of Object.entries({ fn_count_sum: 2, fn_time_sum: 10 })) {
        const metric = metrics.find(metric => metric.name === name);
        assert.ok(metric);
        const sample = metric.values.find(sample => sample.labels.class === labels.class);
        assert.ok(sample);
        assert.deepEqual(sample.labels, labels);
        assert.equal(sample.value, value);
    }
});

it('decorator: profiler', async (t) => {
    let now = 0;
    t.mock.method(Date, 'now', () => now);
    const record = t.mock.method(metricsMonitor, 'recordFunction', () => {});

    class Worker {
        @profiler(5)
        async run(duration: number) {
            now += duration;
            return 42;
        }
    }

    const worker = new Worker();
    await worker.run(5);
    assert.equal(record.mock.callCount(), 0);
    assert.equal(await worker.run(6), 42);
    assert.equal(record.mock.callCount(), 1);
    assert.deepEqual(record.mock.calls[0].arguments, [{ method: 'run', class: 'Worker' }, 6]);
});
