import assert from 'node:assert/strict';
import { it } from 'node:test';
import { TraceContext, TraceContextUtils } from 'nstarter-http-request';

const traceId = '0af7651916cd43dd8448eb211c80319c';
const parentId = 'b7ad6b7169203331';
const example = `00-${traceId}-${parentId}-01`;

it('trace: generate distinct valid trace and span identifiers', () => {
    const trace = TraceContext.generateTraceId();
    const span = TraceContext.generateSpanId();
    assert.ok(TraceContext.isValidTraceId(trace));
    assert.ok(TraceContext.isValidSpanId(span));
    assert.notEqual(TraceContext.generateTraceId(), trace);
    assert.notEqual(TraceContext.generateSpanId(), span);
    assert.ok(TraceContext.isValid(TraceContext.generate()));
});

it('trace: generate identifiers without Web Crypto', (t) => {
    t.mock.getter(globalThis, 'crypto', () => undefined);
    assert.match(TraceContext.generateTraceId(), /^[a-f0-9]{32}$/);
});

it('trace: round-trip the W3C example and normalize case', () => {
    assert.equal(TraceContext.generate({
        traceId,
        parentId
    }), example);
    assert.deepEqual(TraceContextUtils.parseTraceParent('  ' + example.toUpperCase() + '  '), {
        version: '00',
        traceId,
        parentId,
        traceFlags: '01'
    });
});

it('trace: reject invalid IDs, versions and flags', () => {
    for (const invalid of ['', '0'.repeat(32), 'f'.repeat(31), traceId + 'f', 'g' + traceId.slice(1)]) {
        assert.equal(TraceContext.isValidTraceId(invalid), false, invalid);
    }
    for (const invalid of ['', '0'.repeat(16), 'f'.repeat(15), parentId + 'f', 'g' + parentId.slice(1)]) {
        assert.equal(TraceContext.isValidSpanId(invalid), false, invalid);
    }
    for (const invalid of [
        '',
        'invalid',
        `00-${traceId}-${parentId}`,
        `01-${traceId}-${parentId}-01`,
        `00-${'0'.repeat(32)}-${parentId}-01`,
        `00-${traceId}-${'0'.repeat(16)}-01`,
        `00-${traceId}-${parentId}-zz`
    ]) {
        assert.equal(TraceContext.parse(invalid), null, invalid);
        assert.equal(TraceContext.isValid(invalid), false, invalid);
    }
    assert.throws(() => TraceContext.generate({
        traceId: 'bad'
    }), /Invalid trace ID/);
    assert.throws(() => TraceContext.generate({
        parentId: 'bad'
    }), /Invalid span ID/);
    assert.throws(() => TraceContext.createChild('bad'), /Invalid parent/);
    assert.equal(TraceContext.isSampled('bad'), false);
});

it('trace: inherit the trace ID and override sampling for child spans', () => {
    const child = TraceContext.createChild(example);
    const parsed = TraceContext.parse(child);
    assert.equal(parsed?.traceId, traceId);
    assert.notEqual(parsed?.parentId, parentId);
    assert.ok(TraceContext.isSampled(child));
    const unsampled = TraceContext.generate({
        sampled: false
    });
    assert.equal(TraceContext.isSampled(TraceContext.createChild(unsampled)), false);
    assert.equal(TraceContext.isSampled(TraceContext.createChild(example, false)), false);
    assert.ok(TraceContext.isSampled(TraceContext.createChild(unsampled, true)));
});
