import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as sinon from 'sinon';
import { NsHttpClientLogger } from 'nstarter-http-request';
import type { ILogger } from 'nstarter-http-request';

describe('NsHttpClientLogger', () => {
    const createLogger = () => {
        const info = sinon.spy();
        const error = sinon.spy();
        const logger: ILogger = {
            debug: sinon.spy(),
            info,
            warn: sinon.spy(),
            error
        };
        return { logger, info, error };
    };

    afterEach(() => {
        sinon.restore();
    });

    it('应该在过滤器拒绝时跳过日志', () => {
        const { logger, info, error } = createLogger();
        const filter = { shouldLog: () => false };
        const clientLogger = new NsHttpClientLogger({
            logger,
            filter,
            logRequestBody: true,
            logResponseBody: true
        });

        clientLogger.logSuccess({
            request: { method: 'GET', url: 'https://api.test' },
            response: { status: 200, statusText: 'OK', data: 'ok', headers: {}, config: {} as any },
            duration: 10,
            retryCount: 0
        });
        clientLogger.logFailed({
            request: { method: 'POST', url: 'https://api.test' },
            error: new Error('boom'),
            errorCode: 'ERR',
            duration: 5,
            retryCount: 1
        });

        assert.equal(info.called, false);
        assert.equal(error.called, false);
    });

    it('logSuccess 应记录流式完成的指标', () => {
        const { logger, info } = createLogger();
        const clientLogger = new NsHttpClientLogger({
            logger,
            logResponseBody: true,
            bodyMaxLength: 5
        });

        clientLogger.logSuccess({
            request: {
                method: 'GET',
                url: 'https://api.test/stream',
                meta: { traceId: 't1' },
                scenario: 'scene'
            },
            response: { status: 200, statusText: 'OK', data: 'very-long-body', headers: {}, config: {} as any },
            duration: 150,
            retryCount: 0,
            streamMetrics: {
                ttfb: 50,
                completed: true,
                totalDuration: 200,
                bytesTransferred: 2048
            }
        });

        assert.equal(info.calledOnce, true);
        const meta = info.firstCall.args[1];
        assert.equal(meta.responseBody, '# --- stream (completed) --- #');
        assert.ok(meta.streamMetrics.throughput.includes('KB/s'));
        assert.ok(meta.streamMetrics.bytesTransferredHuman.includes('KB'));
    });

    it('logSuccess 流式未完成时应标记 in progress', () => {
        const { logger, info } = createLogger();
        const clientLogger = new NsHttpClientLogger({
            logger,
            logResponseBody: true
        });

        clientLogger.logSuccess({
            request: { method: 'GET', url: 'https://api.test/streaming' },
            response: { status: 200, statusText: 'OK', data: '', headers: {}, config: {} as any },
            duration: 20,
            retryCount: 0,
            streamMetrics: {
                ttfb: 10,
                completed: false
            }
        });

        const meta = info.firstCall.args[1];
        assert.equal(meta.responseBody, '# --- stream (in progress) --- #');
    });

    it('logFailed 应记录请求/响应体并截断特殊类型', () => {
        const { logger, error } = createLogger();
        const clientLogger = new NsHttpClientLogger({
            logger,
            logRequestBody: true
        });

        clientLogger.logFailed({
            request: { method: 'POST', url: 'https://api.test/fail', body: Buffer.from('abc') },
            error: new Error('fail'),
            errorCode: 'E_FAIL',
            duration: 30,
            retryCount: 1,
            status: 500,
            response: {
                status: 500,
                statusText: 'ERR',
                data: Buffer.from('resp'),
                headers: {},
                config: {} as any
            }
        });

        assert.equal(error.calledOnce, true);
        const meta = error.firstCall.args[1];
        assert.equal(meta.requestBody, '# --- buffer (3 bytes) --- #');
        assert.equal(meta.responseBody, '# --- buffer (4 bytes) --- #');
        assert.equal(meta.status, 500);
    });

    it('truncateBody 应处理 arraybuffer / null / undefined / stream', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;
        const arr = new ArrayBuffer(8);
        const stream = {
            pipe: () => {
            }
        };

        assert.equal(instance.truncateBody(arr), '# --- arraybuffer (8 bytes) --- #');
        assert.equal(instance.truncateBody(null), '# --- null --- #');
        assert.equal(instance.truncateBody(undefined), '# --- undefined --- #');
        assert.equal(instance.truncateBody(stream), '# --- stream --- #');
    });

    it('formatBytes 应处理 0 Bytes', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;

        assert.equal(instance['formatBytes'](0), '0 Bytes');
    });

    it('truncateBody 应处理 Blob 标记', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;
        const fakeBlob = { size: 5, constructor: { name: 'Blob' } } as any;

        assert.equal(instance.truncateBody(fakeBlob), '# --- blob (5 bytes) --- #');
    });

    it('buildLogMeta 应计算 streamDuration', () => {
        const { logger, info } = createLogger();
        const clientLogger = new NsHttpClientLogger({
            logger,
            logResponseBody: true
        });

        clientLogger.logSuccess({
            request: { method: 'GET', url: 'https://api.test/stream' },
            response: { status: 200, statusText: 'OK', data: 'ok', headers: {}, config: {} as any },
            duration: 120,
            retryCount: 0,
            streamMetrics: {
                ttfb: 20,
                completed: true,
                totalDuration: 120,
                bytesTransferred: 1024
            }
        });

        const meta = info.firstCall.args[1];
        assert.equal(meta.streamMetrics.streamDuration, 100);
        assert.equal(meta.responseBody, '# --- stream (completed) --- #');
    });

    it('buildLogMeta 应处理完成但无 bytesTransferred 的流', () => {
        const { logger, info } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logResponseBody: true });

        clientLogger.logSuccess({
            request: { method: 'GET', url: 'https://api.test/stream2' },
            response: { status: 200, statusText: 'OK', data: 'ok', headers: {}, config: {} as any },
            duration: 50,
            retryCount: 0,
            streamMetrics: {
                ttfb: 10,
                completed: true,
                totalDuration: 50
            }
        });

        const meta = info.firstCall.args[1];
        assert.equal(meta.streamMetrics.streamDuration, 40);
        assert.equal(meta.responseBody, '# --- stream (completed) --- #');
    });

    it('buildLogMeta 直接调用应计算 streamDuration', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logResponseBody: true });
        const meta = (clientLogger as any).buildLogMeta({
            isSuccess: true,
            request: { method: 'GET', url: 'https://api.test' },
            response: { status: 200, statusText: 'OK', data: 'd', headers: {}, config: {} as any },
            duration: 80,
            retryCount: 0,
            timestamp: Date.now(),
            streamMetrics: {
                ttfb: 10,
                completed: true,
                totalDuration: 80
            }
        });

        assert.equal(meta.streamMetrics.streamDuration, 70);
    });

    it('create 应返回带过滤器的新实例', () => {
        const { logger } = createLogger();
        const clientLogger = NsHttpClientLogger.create(logger, { statusCodes: [500] }, { logRequestBody: true });

        assert.ok(clientLogger instanceof NsHttpClientLogger);
    });

    it('truncateBody 应直接返回短字符串', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;

        assert.equal(instance.truncateBody('short'), 'short');
    });

    it('truncateBody 对小对象返回原对象', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;
        const obj = { a: 1 };

        assert.equal(instance.truncateBody(obj), obj);
    });

    it('truncateBody 应返回数值和布尔', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;

        assert.equal(instance.truncateBody(42), 42);
        assert.equal(instance.truncateBody(true), true);
    });

    it('truncateBody 应截断过大的对象', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true, bodyMaxLength: 10 });
        const instance: any = clientLogger;
        const obj = { a: 'very-long-value' };

        const result = instance.truncateBody(obj);
        assert.equal(typeof result, 'string');
        assert.ok(result.includes('(truncated)'));
    });

    it('truncateBody 无法序列化时返回占位符', () => {
        const { logger } = createLogger();
        const clientLogger = new NsHttpClientLogger({ logger, logRequestBody: true });
        const instance: any = clientLogger;
        const circular: any = { name: 'test' };
        circular.self = circular;

        assert.equal(instance.truncateBody(circular), '[unable to serialize body]');
    });
});
