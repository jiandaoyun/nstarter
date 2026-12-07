import assert from 'node:assert/strict';
import { it } from 'node:test';
import { SpanStatusCode } from '@opentelemetry/api';
import { finishedSpan } from './setup.js';
const { testService } = await import('./lib/services/index.js');

it('service: func', async () => {
    testService.func();
    await finishedSpan('TestService::func');
});

it('service: async parent', async () => {
    assert.equal(await testService.asyncFunc(), 'bar');
    const parent = await finishedSpan('TestService::asyncFunc');
    const child = await finishedSpan('RefService::foo');
    assert.equal(child.parentSpanContext?.spanId, parent.spanContext().spanId);
});

it('service: callback', async () => {
    let called = false;
    await testService.callbackFunc(() => { called = true; });
    assert.ok(called);
    await finishedSpan('TestService::callbackFunc');
});

it('service: error', async () => {
    await assert.rejects(testService.errorFunc(), /Test Error/);
    assert.equal((await finishedSpan('TestService::errorFunc')).status.code, SpanStatusCode.ERROR);
});

it('service: callback error', async () => {
    const error = await new Promise<Error>(resolve => testService.callbackErrorFunc(resolve));
    assert.equal(error.message, 'Test Error');
    const span = await finishedSpan('TestService::callbackErrorFunc');
    assert.equal(span.status.code, SpanStatusCode.ERROR);
    assert.ok(span.events.some(event => event.name === 'exception'));
});
