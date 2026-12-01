import assert from 'node:assert/strict';
import { it } from 'node:test';
import { SpanStatusCode } from '@opentelemetry/api';
import { finishedSpan } from './setup.js';
import { TestClass } from './lib/test.class.js';

const example = new TestClass();

it('decorator: func', async () => {
    assert.equal(example.func(), 'decorator');
    const span = await finishedSpan('TestClass::func');
    assert.equal(span.attributes.example, true);
    assert.equal(span.attributes['baggage.suite'], 'decorator');
});

it('decorator: async parent', async () => {
    await example.asyncFunc();
    const parent = await finishedSpan('TestClass::asyncFunc');
    const child = await finishedSpan('TestClass::func');
    assert.equal(child.parentSpanContext?.spanId, parent.spanContext().spanId);
});

it('decorator: callback', async () => {
    await new Promise<void>(resolve => example.callbackFunc(resolve));
    await finishedSpan('TestClass::callback');
});

it('decorator: untraced callback', async () => {
    await new Promise<void>(resolve => example.callbackFuncWithoutTrace(resolve));
    await finishedSpan('TestClass::callbackFuncWithoutTrace');
});

it('decorator: error', async () => {
    assert.throws(() => example.errorFunc(), /Test Error/);
    assert.equal((await finishedSpan('TestClass::errorFunc')).status.code, SpanStatusCode.ERROR);
});
