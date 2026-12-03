/**
 * W3C Trace Context 工具测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TraceContextUtils } from 'nstarter-http-request';

const {
    generateTraceId,
    generateSpanId,
    generateTraceParent,
    parseTraceParent,
    isValidTraceParent,
    isValidTraceId,
    isValidSpanId,
    createChildSpan,
    isSampled,
    TraceContext
} = TraceContextUtils;

describe('TraceContext Utils', () => {
    describe('generateTraceId', () => {
        it('应该生成有效的 32 位十六进制字符串', () => {
            const traceId = generateTraceId();
            assert.match(traceId, /^[0-9a-f]{32}$/);
            assert.notEqual(traceId, '00000000000000000000000000000000');
        });

        it('应该生成唯一的跟踪 ID', () => {
            const id1 = generateTraceId();
            const id2 = generateTraceId();
            assert.notEqual(id1, id2);
        });

        it('在无 getRandomValues 时应走随机数回退逻辑', () => {
            const originalCrypto = (globalThis as any).crypto;
            const originalGetRandomValues = originalCrypto?.getRandomValues;
            if (originalCrypto) {
                (originalCrypto as any).getRandomValues = undefined;
            }

            const traceId = generateTraceId();

            if (originalCrypto) {
                (originalCrypto as any).getRandomValues = originalGetRandomValues;
            }

            assert.match(traceId, /^[0-9a-f]{32}$/);
        });
    });

    describe('generateSpanId', () => {
        it('应该生成有效的 16 位十六进制字符串', () => {
            const spanId = generateSpanId();
            assert.match(spanId, /^[0-9a-f]{16}$/);
            assert.notEqual(spanId, '0000000000000000');
        });

        it('应该生成唯一的跨度 ID', () => {
            const id1 = generateSpanId();
            const id2 = generateSpanId();
            assert.notEqual(id1, id2);
        });
    });

    describe('isValidTraceId', () => {
        it('应该验证正确的跟踪 ID', () => {
            assert.equal(isValidTraceId('0af7651916cd43dd8448eb211c80319c'), true);
            assert.equal(isValidTraceId('FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF'), true);
        });

        it('应该拒绝无效的跟踪 ID', () => {
            assert.equal(isValidTraceId('00000000000000000000000000000000'), false); // all zeros
            assert.equal(isValidTraceId('0af7651916cd43dd8448eb211c80319'), false);  // too short
            assert.equal(isValidTraceId('0af7651916cd43dd8448eb211c80319caa'), false); // too long
            assert.equal(isValidTraceId('0af7651916cd43dd8448eb211c80319g'), false); // invalid char
            assert.equal(isValidTraceId(''), false); // empty
        });
    });

    describe('isValidSpanId', () => {
        it('应该验证正确的跨度 ID', () => {
            assert.equal(isValidSpanId('b7ad6b7169203331'), true);
            assert.equal(isValidSpanId('FFFFFFFFFFFFFFFF'), true);
        });

        it('应该拒绝无效的跨度 ID', () => {
            assert.equal(isValidSpanId('0000000000000000'), false); // all zeros
            assert.equal(isValidSpanId('b7ad6b716920333'), false);  // too short
            assert.equal(isValidSpanId('b7ad6b7169203331aa'), false); // too long
            assert.equal(isValidSpanId('b7ad6b716920333g'), false); // invalid char
            assert.equal(isValidSpanId(''), false); // empty
        });
    });

    describe('generateTraceParent', () => {
        it('应该使用默认选项生成有效的 traceparent', () => {
            const traceparent = generateTraceParent();
            assert.match(traceparent, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
        });

        it('应该生成未采样的有效 traceparent（sampled=false）', () => {
            const traceparent = generateTraceParent({ sampled: false });
            assert.match(traceparent, /^00-[0-9a-f]{32}-[0-9a-f]{16}-00$/);
        });

        it('应该使用自定义跟踪 ID 和父 ID', () => {
            const traceId = '0af7651916cd43dd8448eb211c80319c';
            const parentId = 'b7ad6b7169203331';
            const traceparent = generateTraceParent({ traceId, parentId });
            assert.equal(traceparent, `00-${ traceId }-${ parentId }-01`);
        });

        it('应该为无效的跟踪 ID 抛出错误', () => {
            assert.throws(() => {
                generateTraceParent({ traceId: '00000000000000000000000000000000' });
            }, /Invalid trace ID/);
        });

        it('应该为无效的跨度 ID 抛出错误', () => {
            assert.throws(() => {
                generateTraceParent({ parentId: '0000000000000000' });
            }, /Invalid span ID/);
        });
    });

    describe('parseTraceParent', () => {
        it('应该解析有效的 traceparent', () => {
            const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            const parsed = parseTraceParent(traceparent);

            assert.notEqual(parsed, null);
            assert.equal(parsed?.version, '00');
            assert.equal(parsed?.traceId, '0af7651916cd43dd8448eb211c80319c');
            assert.equal(parsed?.parentId, 'b7ad6b7169203331');
            assert.equal(parsed?.traceFlags, '01');
        });

        it('应该规范化为小写', () => {
            const traceparent = '00-0AF7651916CD43DD8448EB211C80319C-B7AD6B7169203331-01';
            const parsed = parseTraceParent(traceparent);

            assert.equal(parsed?.traceId, '0af7651916cd43dd8448eb211c80319c');
            assert.equal(parsed?.parentId, 'b7ad6b7169203331');
        });

        it('应该为无效的 traceparent 返回 null', () => {
            assert.equal(parseTraceParent(''), null);
            assert.equal(parseTraceParent('invalid'), null);
            assert.equal(parseTraceParent('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331'), null); // missing flags
            assert.equal(parseTraceParent('01-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'), null); // unsupported version
            assert.equal(parseTraceParent('00-00000000000000000000000000000000-b7ad6b7169203331-01'), null); // all-zero trace ID
            assert.equal(parseTraceParent('00-0af7651916cd43dd8448eb211c80319c-0000000000000000-01'), null); // all-zero span ID
        });

        it('应该处理空白字符', () => {
            const traceparent = '  00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01  ';
            const parsed = parseTraceParent(traceparent);
            assert.notEqual(parsed, null);
        });
    });

    describe('isValidTraceParent', () => {
        it('应该验证正确的 traceparent', () => {
            assert.equal(isValidTraceParent('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'), true);
            assert.equal(isValidTraceParent('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00'), true);
        });

        it('应该拒绝无效的 traceparent', () => {
            assert.equal(isValidTraceParent(''), false);
            assert.equal(isValidTraceParent('invalid'), false);
            assert.equal(isValidTraceParent('00-invalid-b7ad6b7169203331-01'), false);
        });
    });

    describe('createChildSpan', () => {
        it('应该创建具有相同跟踪 ID 的子跨度', () => {
            const parent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            const child = createChildSpan(parent);

            const parentParsed = parseTraceParent(parent);
            const childParsed = parseTraceParent(child);

            assert.equal(childParsed?.traceId, parentParsed?.traceId);
            assert.notEqual(childParsed?.parentId, parentParsed?.parentId); // different span ID
            assert.equal(childParsed?.traceFlags, '01'); // inherit sampled flag
        });

        it('应该继承父级的采样决策', () => {
            const sampledParent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            const unsampledParent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00';

            const sampledChild = createChildSpan(sampledParent);
            const unsampledChild = createChildSpan(unsampledParent);

            assert.equal(parseTraceParent(sampledChild)?.traceFlags, '01');
            assert.equal(parseTraceParent(unsampledChild)?.traceFlags, '00');
        });

        it('应该允许覆盖采样决策', () => {
            const parent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            const child = createChildSpan(parent, false);

            assert.equal(parseTraceParent(child)?.traceFlags, '00');
        });

        it('应该为无效的父级抛出错误', () => {
            assert.throws(() => {
                createChildSpan('invalid-traceparent');
            }, /Invalid parent traceparent/);
        });
    });

    describe('isSampled', () => {
        it('应该检测已采样的 traceparent', () => {
            assert.equal(isSampled('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'), true);
        });

        it('应该检测未采样的 traceparent', () => {
            assert.equal(isSampled('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00'), false);
        });

        it('应该为无效的 traceparent 返回 false', () => {
            assert.equal(isSampled('invalid'), false);
        });
    });

    describe('TraceContext class', () => {
        it('应该提供所有工具方法', () => {
            assert.equal(typeof TraceContext.generate, 'function');
            assert.equal(typeof TraceContext.parse, 'function');
            assert.equal(typeof TraceContext.isValid, 'function');
            assert.equal(typeof TraceContext.createChild, 'function');
            assert.equal(typeof TraceContext.isSampled, 'function');
            assert.equal(typeof TraceContext.generateTraceId, 'function');
            assert.equal(typeof TraceContext.generateSpanId, 'function');
            assert.equal(typeof TraceContext.isValidTraceId, 'function');
            assert.equal(typeof TraceContext.isValidSpanId, 'function');
        });

        it('应该通过类方法正确工作', () => {
            const traceparent = TraceContext.generate();
            assert.equal(TraceContext.isValid(traceparent), true);
            assert.equal(TraceContext.isSampled(traceparent), true);

            const parsed = TraceContext.parse(traceparent);
            assert.notEqual(parsed, null);

            const child = TraceContext.createChild(traceparent);
            assert.equal(TraceContext.isValid(child), true);
        });
    });

    describe('Real-world scenarios', () => {
        it('应该支持完整的分布式跟踪流程', () => {
            // Service A generates initial traceparent
            const serviceATrace = generateTraceParent({ sampled: true });
            assert.equal(isValidTraceParent(serviceATrace), true);

            // Service B receives the traceparent and creates a child span
            const serviceBTrace = createChildSpan(serviceATrace);
            assert.equal(isValidTraceParent(serviceBTrace), true);

            // Service C receives from Service B and creates another child span
            const serviceCTrace = createChildSpan(serviceBTrace);
            assert.equal(isValidTraceParent(serviceCTrace), true);

            // All should share the same trace ID
            const aTrace = parseTraceParent(serviceATrace);
            const bTrace = parseTraceParent(serviceBTrace);
            const cTrace = parseTraceParent(serviceCTrace);

            assert.equal(aTrace?.traceId, bTrace?.traceId);
            assert.equal(bTrace?.traceId, cTrace?.traceId);

            // But have different span IDs
            assert.notEqual(aTrace?.parentId, bTrace?.parentId);
            assert.notEqual(bTrace?.parentId, cTrace?.parentId);

            // All should be sampled
            assert.equal(isSampled(serviceATrace), true);
            assert.equal(isSampled(serviceBTrace), true);
            assert.equal(isSampled(serviceCTrace), true);
        });

        it('应该处理 W3C 规范示例', () => {
            // Example from W3C spec
            const exampleTrace = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';

            assert.equal(isValidTraceParent(exampleTrace), true);

            const parsed = parseTraceParent(exampleTrace);
            assert.deepEqual(parsed, {
                version: '00',
                traceId: '0af7651916cd43dd8448eb211c80319c',
                parentId: 'b7ad6b7169203331',
                traceFlags: '01'
            });

            assert.equal(isSampled(exampleTrace), true);
        });
    });
});

