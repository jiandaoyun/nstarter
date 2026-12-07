import assert from 'node:assert/strict';
import { after, beforeEach } from 'node:test';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Core 保留 workspace 链接供 OTel 拦截，被测包按实际路径加载供 c8 映射源码。
const entry = realpathSync(fileURLToPath(import.meta.resolve('nstarter-otel-trace')));
const plugin: typeof import('nstarter-otel-trace') = await import(pathToFileURL(entry).href);
const { CustomBaggageSpanProcessor, NStarterInstrumentation, TraceSDK } = plugin;
export const { span } = plugin;

const exporter = new InMemorySpanExporter();
const processor = new SimpleSpanProcessor({ exporter });
const sdk = new TraceSDK({
    autoDetectResources: false,
    instrumentations: [new NStarterInstrumentation({ traceCallback: true })],
    spanProcessors: [new CustomBaggageSpanProcessor(), processor]
});

sdk.start();
beforeEach(() => exporter.reset());
after(() => sdk.shutdown());

export async function finishedSpan(name: string) {
    await processor.forceFlush();
    const span = exporter.getFinishedSpans().find(item => item.name === name);
    assert.ok(span, name);
    return span;
}
