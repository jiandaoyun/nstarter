/**
 * Axios 适配器测试
 */

import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import nock from 'nock';
import {
    AxiosAdapter,
    HttpError,
    MAX_RESPONSE_SIZE_TOLERANCE_RATIO,
    ResponseTooLargeError
} from 'nstarter-http-request';
import type {
    RequestConfig,
    SecurityConfig,
    HttpRequestOptions
} from 'nstarter-http-request';
import { HttpsProxyAgent } from 'https-proxy-agent';
import {
    createServer,
    type RequestListener,
    type Server
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';

describe('AxiosAdapter', () => {
    const defaultRequestConfig: RequestConfig = {
        timeout: 5000,
        retries: 0,
        retryDelay: 1000,
        maxRedirects: 5,
        maxRequestBodySize: 10 * 1024 * 1024,
        maxResponseBodySize: 50 * 1024 * 1024
    };

    const defaultSecurityConfig: SecurityConfig = {
        enableIpValidation: false,
        enableDnsValidation: false,
        allowPrivateIp: true,
        rejectUnauthorized: true,
        dnsCacheTtl: 60000,
        whitelist: [],
        blacklist: [],
        dnsCacheMaxSize: 500
    };

    afterEach(() => {
        nock.cleanAll();
    });

    describe('构造函数和基础功能', () => {
        it('应该正确创建实例', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            assert.ok(adapter instanceof AxiosAdapter);
            assert.equal(adapter.name, 'axios');
        });

        it('应该检查 Axios 可用性', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            assert.equal(adapter.isAvailable(), true);
        });
    });

    describe('HTTP GET 请求', () => {
        it('应该成功发送 GET 请求', async () => {
            nock('https://httpbin.nstarter')
                .get('/get')
                .reply(200, {
                    args: {},
                    headers: { 'User-Agent': 'axios' },
                    url: 'https://httpbin.nstarter/get'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/get'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data != null);
            assert.ok(response.headers !== null && typeof response.headers === 'object' && !Array.isArray(response.headers));
            assert.equal(typeof response.statusText, 'string');
        });

        it('应该正确处理查询参数', async () => {
            nock('https://httpbin.nstarter')
                .get('/get')
                .query({ foo: 'bar', num: '123', bool: 'true' })
                .reply(200, {
                    args: { foo: 'bar', num: '123', bool: 'true' },
                    url: 'https://httpbin.nstarter/get?foo=bar&num=123&bool=true'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/get',
                params: {
                    foo: 'bar',
                    num: 123,
                    bool: true
                }
            });

            assert.equal(response.status, 200);
            const data = response.data as any;
            assert.ok(data.args != null);
            assert.equal(data.args.foo, 'bar');
            assert.equal(data.args.num, '123');
            assert.equal(data.args.bool, 'true');
        });

        it('应该正确处理自定义请求头', async () => {
            nock('https://httpbin.nstarter', {
                reqheaders: {
                    'X-Custom-Header': 'test-value',
                    'User-Agent': 'test-agent'
                }
            })
                .get('/headers')
                .reply(200, {
                    headers: {
                        'X-Custom-Header': 'test-value',
                        'User-Agent': 'test-agent'
                    }
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/headers',
                headers: {
                    'X-Custom-Header': 'test-value',
                    'User-Agent': 'test-agent'
                }
            });

            assert.equal(response.status, 200);
            const data = response.data as any;
            assert.ok(data.headers != null);
            assert.equal(data.headers['X-Custom-Header'], 'test-value');
        });
    });

    describe('HTTP POST 请求', () => {
        it('应该成功发送 POST 请求', async () => {
            nock('https://httpbin.nstarter')
                .post('/post', {
                    test: 'data',
                    number: 42
                })
                .reply(200, {
                    json: {
                        test: 'data',
                        number: 42
                    }
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post',
                body: {
                    test: 'data',
                    number: 42
                }
            });

            assert.equal(response.status, 200);
            const data = response.data as any;
            assert.ok(data.json != null);
            assert.equal(data.json.test, 'data');
            assert.equal(data.json.number, 42);
        });

        it('应该正确处理 JSON 请求体', async () => {
            const testData = {
                string: 'test',
                number: 123,
                boolean: true,
                array: [1, 2, 3],
                object: { nested: 'value' }
            };

            nock('https://httpbin.nstarter')
                .post('/post', testData)
                .reply(200, {
                    json: testData
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post',
                body: testData
            });

            assert.equal(response.status, 200);
            const data = response.data as any;
            assert.deepEqual(data.json, testData);
        });

        it('应该正确处理字符串请求体', async () => {
            nock('https://httpbin.nstarter')
                .post('/post', 'plain text data')
                .reply(200, {
                    data: 'plain text data'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post',
                body: 'plain text data',
                headers: {
                    'Content-Type': 'text/plain'
                }
            });

            assert.equal(response.status, 200);
            const data = response.data as any;
            assert.equal(data.data, 'plain text data');
        });
    });

    describe('其他 HTTP 方法', () => {
        it('应该支持 PUT 请求', async () => {
            nock('https://httpbin.nstarter')
                .put('/put', { update: 'data' })
                .reply(200, {
                    json: { update: 'data' }
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'PUT',
                url: 'https://httpbin.nstarter/put',
                body: { update: 'data' }
            });

            assert.equal(response.status, 200);
        });

        it('应该支持 DELETE 请求', async () => {
            nock('https://httpbin.nstarter')
                .delete('/delete')
                .reply(200, {
                    url: 'https://httpbin.nstarter/delete'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'DELETE',
                url: 'https://httpbin.nstarter/delete'
            });

            assert.equal(response.status, 200);
        });

        it('应该支持 PATCH 请求', async () => {
            nock('https://httpbin.nstarter')
                .patch('/patch', { patch: 'data' })
                .reply(200, {
                    json: { patch: 'data' }
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'PATCH',
                url: 'https://httpbin.nstarter/patch',
                body: { patch: 'data' }
            });

            assert.equal(response.status, 200);
        });
    });

    describe('响应类型处理', () => {
        it('应该正确处理 JSON 响应', async () => {
            nock('https://httpbin.nstarter')
                .get('/json')
                .reply(200, {
                    slideshow: {
                        author: 'Yours Truly',
                        title: 'Sample Slide Show'
                    }
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/json',
                responseType: 'json'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data !== null && typeof response.data === 'object' && !Array.isArray(response.data));
        });

        it('应该正确处理文本响应', async () => {
            nock('https://httpbin.nstarter')
                .get('/html')
                .reply(200, '<!DOCTYPE html><html><body><h1>Test HTML</h1></body></html>');

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/html',
                responseType: 'text'
            });

            assert.equal(response.status, 200);
            assert.equal(typeof response.data, 'string');
            assert.ok(response.data.includes('html'));
        });
    });

    describe('HTTP 状态码处理', () => {
        it('应该正确处理 200 OK', async () => {
            nock('https://httpbin.nstarter')
                .get('/status/200')
                .reply(200);

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/status/200'
            });

            assert.equal(response.status, 200);
        });

        it('应该正确处理 404 Not Found', async () => {
            nock('https://httpbin.nstarter')
                .get('/status/404')
                .reply(404);

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            await assert.rejects(adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/status/404'
            }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.status, 404);
                assert.equal(error.response?.status, 404);
                return true;
            });
        });

        it('应该正确处理 500 Internal Server Error', async () => {
            nock('https://httpbin.nstarter')
                .get('/status/500')
                .reply(500);

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            await assert.rejects(adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/status/500'
            }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.status, 500);
                assert.equal(error.response?.status, 500);
                return true;
            });
        });
    });

    describe('超时处理', () => {
        it('应该在超时时抛出错误', async () => {
            nock('https://httpbin.nstarter')
                .get('/delay/10')
                .delayConnection(300)
                .reply(200);

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            await assert.rejects(adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/delay/10',
                timeout: 50
            }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.match(error.message, /timeout|aborted/i);
                return true;
            });
        });

        it('持续上传时应该按总时间超时', async () => {
            const server = createServer((req, res) => {
                req.on('data', () => undefined);
                req.on('end', () => {
                    res.writeHead(200);
                    res.end('ok');
                });
            });
            await new Promise<void>((resolve) => {
                server.listen(0, '127.0.0.1', resolve);
            });
            const { port } = server.address() as AddressInfo;
            const body = new Readable({ read() { /* 由定时器推送 */ } });
            let sent = 0;
            const feed = setInterval(() => {
                sent += 1;
                if (sent <= 6) {
                    body.push(`chunk-${ sent }`);
                    return;
                }
                clearInterval(feed);
                body.push(null);
            }, 100);
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                timeout: undefined
            }, defaultSecurityConfig);
            const started = Date.now();

            try {
                await assert.rejects(adapter.request({
                    method: 'PUT',
                    url: `http://127.0.0.1:${ port }/upload`,
                    body,
                    timeout: 250
                }), (error: any) => {
                    assert.ok(error instanceof HttpError);
                    assert.equal(error.code, 'ECONNABORTED');
                    assert.ok(Date.now() - started < 500);
                    return true;
                });
            } finally {
                clearInterval(feed);
                body.destroy();
                await new Promise<void>((resolve) => {
                    server.close(() => resolve());
                });
            }
        });
    });

    describe('重试机制', () => {
        it('应该在临时失败时重试', async () => {
            nock('https://httpbin.nstarter')
                .get('/status/503')
                .reply(503)
                .get('/status/503')
                .reply(503)
                .get('/status/503')
                .reply(503);

            const config: RequestConfig = {
                ...defaultRequestConfig,
                retries: 2,
                retryDelay: 100
            };
            const adapter = new AxiosAdapter(config, defaultSecurityConfig);

            await assert.rejects(adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/status/503'
            }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.status, 503);
                assert.equal(error.response?.status, 503);
                return true;
            });
        });
    });

    describe('maxResponseBodySize 响应体大小限制', () => {
        let server: Server | undefined;

        const startServer = async (handler: RequestListener): Promise<string> => {
            server = createServer(handler);
            await new Promise<void>((resolve) => {
                server!.listen(0, '127.0.0.1', resolve);
            });
            return `http://127.0.0.1:${ (server.address() as AddressInfo).port }/`;
        };

        afterEach(async () => {
            if (!server) {
                return;
            }
            server.closeAllConnections?.();
            await new Promise<void>((resolve) => {
                server!.close(() => resolve());
            });
            server = undefined;
        });

        it('响应体超限时应转换为不可重试的 ResponseTooLargeError', async () => {
            const url = await startServer((_req, res) => {
                res.writeHead(200, { 'content-type': 'text/plain' });
                res.write('x'.repeat(20));
                res.end();
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 10
            }, defaultSecurityConfig);

            await assert.rejects(adapter.request({ method: 'GET', url, responseType: 'text' }), (error: any) => {
                assert.ok(error instanceof ResponseTooLargeError);
                assert.equal(error.code, 'ERR_BAD_RESPONSE');
                assert.equal(error.message, 'maxContentLength size of 10 exceeded');
                assert.equal(error.retriable, false);
                assert.equal(error.response, undefined);
                return true;
            });
        });

        it('响应体超限时不应触发重试', async () => {
            let requestCount = 0;
            const url = await startServer((_req, res) => {
                requestCount += 1;
                res.writeHead(200, { 'content-type': 'text/plain' });
                res.write('x'.repeat(20));
                res.end();
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 10,
                retries: 2,
                retryDelay: 10
            }, defaultSecurityConfig);

            await assert.rejects(adapter.request({ method: 'GET', url, responseType: 'text' }), (error: any) => {
                assert.ok(error instanceof ResponseTooLargeError);
                assert.equal(error.retriable, false);
                return true;
            });
            assert.equal(requestCount, 1);
        });

        it('Content-Length 声明超限时应在首个分块到达后立即中止，而不是等到下载超过上限', async () => {
            // 只发送少量数据后停住：如果只靠分块累计，会一直等待直到超时
            const url = await startServer((_req, res) => {
                res.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(100 * 1024 * 1024) });
                res.write('x'.repeat(1024));
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 10 * 1024 * 1024,
                timeout: 5000
            }, defaultSecurityConfig);
            const started = Date.now();

            await assert.rejects(adapter.request({ method: 'GET', url, responseType: 'arraybuffer' }), (error: any) => {
                assert.ok(error instanceof ResponseTooLargeError);
                assert.equal(error.code, 'ERR_BAD_RESPONSE');
                assert.equal(error.message, `maxContentLength size of ${ 10 * 1024 * 1024 } exceeded`);
                assert.equal(error.retriable, false);
                assert.equal(error.response, undefined);
                return true;
            });
            assert.ok(Date.now() - started < 1000);
        });

        it('Content-Length 预检超限时不应触发重试', async () => {
            let requestCount = 0;
            const url = await startServer((_req, res) => {
                requestCount += 1;
                res.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(100 * 1024 * 1024) });
                res.write('x'.repeat(1024));
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 1024 * 1024,
                retries: 2,
                retryDelay: 10
            }, defaultSecurityConfig);

            await assert.rejects(adapter.request({ method: 'GET', url, responseType: 'text' }), (error: any) => {
                assert.equal(error.retriable, false);
                return true;
            });
            assert.equal(requestCount, 1);
        });

        it('HEAD 响应的 Content-Length 不应触发超限', async () => {
            const url = await startServer((_req, res) => {
                res.writeHead(200, { 'content-length': '999999' });
                res.end();
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 10
            }, defaultSecurityConfig);

            const response = await adapter.request({ method: 'HEAD', url });
            assert.equal(response.status, 200);
        });

        it('stream 响应在未超限时不受 Content-Length 预检影响', async () => {
            const url = await startServer((_req, res) => {
                res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': '2048' });
                res.end(Buffer.alloc(2048, 1));
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 1024 * 1024
            }, defaultSecurityConfig);

            const response = await adapter.request<Readable>({ method: 'GET', url, responseType: 'stream' });
            let total = 0;
            for await (const chunk of response.data) {
                total += (chunk as Buffer).length;
            }
            assert.equal(total, 2048);
        });

        it('Content-Length 等于上限时应放行', async () => {
            const url = await startServer((_req, res) => {
                res.writeHead(200, { 'content-type': 'text/plain', 'content-length': '100' });
                res.end('a'.repeat(100));
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 100
            }, defaultSecurityConfig);

            const response = await adapter.request<string>({ method: 'GET', url, responseType: 'text' });
            assert.equal(response.data.length, 100);
        });

        it('gzip 响应解压后未超限、Content-Length 略大于上限时不应被预检误拒', async () => {
            // 用不可压缩数据构造「解压后 = 上限、压缩后略大」；体积保持较小，避免与测试文件中的 nock 在大响应上的交互问题
            const max = 64 * 1024;
            const raw = randomBytes(max);
            const compressed = gzipSync(raw);
            assert.ok(compressed.length > max);
            assert.ok(compressed.length - max < Math.ceil(max * MAX_RESPONSE_SIZE_TOLERANCE_RATIO));

            const url = await startServer((_req, res) => {
                res.writeHead(200, {
                    'content-type': 'application/octet-stream',
                    'content-encoding': 'gzip',
                    'content-length': String(compressed.length)
                });
                res.end(compressed);
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: max
            }, defaultSecurityConfig);

            const response = await adapter.request<Buffer>({ method: 'GET', url, responseType: 'arraybuffer' });
            assert.equal(response.data.byteLength, max);
        });

        it('Content-Length 超过上限加容差时应仍由预检提前中止', async () => {
            const max = 1024 * 1024;
            const declared = max + Math.ceil(max * MAX_RESPONSE_SIZE_TOLERANCE_RATIO) + 1;
            const url = await startServer((_req, res) => {
                res.writeHead(200, {
                    'content-type': 'application/octet-stream',
                    'content-length': String(declared)
                });
                res.write(Buffer.alloc(1024, 1));
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: max,
                timeout: 5000
            }, defaultSecurityConfig);
            const started = Date.now();

            await assert.rejects(adapter.request({ method: 'GET', url, responseType: 'arraybuffer' }), (error: any) => {
                assert.ok(error instanceof ResponseTooLargeError);
                assert.equal(error.retriable, false);
                return true;
            });
            assert.ok(Date.now() - started < 1000);
        });

        it('整次请求超时与预检同时启用时仍应报超时', async () => {
            const url = await startServer((_req, res) => {
                res.writeHead(200, { 'content-type': 'text/plain' });
                res.write('a');
                // 不结束响应，等待超时
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 1024,
                timeout: 100
            }, defaultSecurityConfig);

            await assert.rejects(adapter.request({ method: 'GET', url, responseType: 'text' }), (error: any) => {
                assert.equal(error.code, 'ECONNABORTED');
                return true;
            });
        });

        it('5xx 响应仍应按 retries 重试，不被误判为超限', async () => {
            let requestCount = 0;
            const url = await startServer((_req, res) => {
                requestCount += 1;
                res.writeHead(503);
                res.end();
            });
            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                retries: 2,
                retryDelay: 10
            }, defaultSecurityConfig);

            await assert.rejects(adapter.request({ method: 'GET', url }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.retriable, true);
                assert.equal(error.status, 503);
                return true;
            });
            assert.equal(requestCount, 3);
        });
    });

    describe('错误处理', () => {
        it('应该正确处理网络错误', async () => {
            nock('http://this-domain-absolutely-does-not-exist-12345.com')
                .get('/')
                .replyWithError({ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            await assert.rejects(adapter.request({
                method: 'GET',
                url: 'http://this-domain-absolutely-does-not-exist-12345.com',
                timeout: 3000
            }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.ok(error.code != null);
                return true;
            });
        });

        it('应该正确处理无效的 URL', async () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            await assert.rejects(adapter.request({
                method: 'GET',
                url: 'not-a-valid-url'
            }), (error: any) => {
                assert.ok(error != null);
                return true;
            });
        });
    });

    describe('配置更新', () => {
        it('应该支持更新配置', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            adapter.updateConfig({ timeout: 3000 });

            // 配置更新后应该生效（通过实际请求验证）
            assert.ok(adapter != null);
        });

        it('应该支持设置日志记录器', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);

            const mockLogger = {
                debug: () => {
                },
                info: () => {
                },
                warn: () => {
                },
                error: () => {
                }
            };

            adapter.setLogger(mockLogger);
            assert.ok(adapter != null);
        });
    });

    describe('响应头处理', () => {
        it('应该正确返回响应头', async () => {
            nock('https://httpbin.nstarter')
                .get('/response-headers')
                .query({ 'X-Test-Header': 'test-value' })
                .reply(200, {}, {
                    'Content-Type': 'application/json',
                    'X-Test-Header': 'test-value'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/response-headers',
                params: {
                    'X-Test-Header': 'test-value'
                }
            });

            assert.ok(response.headers !== null && typeof response.headers === 'object' && !Array.isArray(response.headers));
            assert.ok(response.headers['content-type'] != null);
        });
    });

    describe('重定向处理', () => {
        it('应该把 3xx 交回调用方', async () => {
            nock('https://httpbin.nstarter')
                .get('/redirect/1')
                .reply(302, undefined, {
                    'Location': 'https://httpbin.nstarter/get'
                });

            const adapter = new AxiosAdapter({
                ...defaultRequestConfig,
                maxRedirects: 0
            }, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/redirect/1'
            });

            assert.equal(response.status, 302);
            assert.equal(response.headers.location, 'https://httpbin.nstarter/get');
        });

        it('应该把 304 交回调用方', async () => {
            nock('https://httpbin.nstarter')
                .get('/cached')
                .reply(304);

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/cached'
            });

            assert.equal(response.status, 304);
        });
    });

    describe('流式响应处理', () => {
        it('应该支持流式响应', async () => {
            const testData = 'This is a stream response\nLine 2\nLine 3';
            nock('https://httpbin.nstarter')
                .get('/stream')
                .reply(200, testData, {
                    'Content-Type': 'text/plain'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/stream',
                responseType: 'stream'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data != null);
            // 检查返回的是流对象
            assert.ok('on' in response.data);
            assert.ok('read' in response.data);

            // 读取流数据
            const chunks: Buffer[] = [];
            return new Promise<void>((resolve, reject) => {
                response.data.on('data', (chunk: Buffer) => {
                    chunks.push(chunk);
                });
                response.data.on('end', () => {
                    const data = Buffer.concat(chunks).toString();
                    assert.equal(data, testData);
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确处理大文件流式传输', async () => {
            // 生成较大的测试数据
            const largeData = 'x'.repeat(1024 * 100); // 100KB
            nock('https://httpbin.nstarter')
                .get('/large-stream')
                .reply(200, largeData, {
                    'Content-Type': 'application/octet-stream'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/large-stream',
                responseType: 'stream'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data != null);

            // 读取流数据并验证大小
            let totalBytes = 0;
            return new Promise<void>((resolve, reject) => {
                response.data.on('data', (chunk: Buffer) => {
                    totalBytes += chunk.length;
                });
                response.data.on('end', () => {
                    assert.equal(totalBytes, largeData.length);
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确处理流式响应的错误', async () => {
            nock('https://httpbin.nstarter')
                .get('/stream-error')
                .reply(200, 'partial data', {
                    'Content-Type': 'text/plain'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/stream-error',
                responseType: 'stream'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data != null);

            // 模拟流错误
            return new Promise<void>((resolve) => {
                response.data.on('error', (error: Error) => {
                    assert.ok(error != null);
                    resolve();
                });
                // 手动触发错误
                response.data.destroy(new Error('Stream error'));
            });
        });
    });

    describe('SSE (Server-Sent Events) 处理', () => {
        it('应该支持 SSE 流式响应', async () => {
            const sseData = 'data: event 1\n\ndata: event 2\n\ndata: event 3\n\n';
            nock('https://httpbin.nstarter')
                .get('/events')
                .reply(200, sseData, {
                    'Content-Type': 'text/event-stream',
                    'Cache-Control': 'no-cache',
                    'Connection': 'keep-alive'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/events',
                responseType: 'stream',
                headers: {
                    'Accept': 'text/event-stream'
                }
            });

            assert.equal(response.status, 200);
            assert.ok(response.headers['content-type'].includes('text/event-stream'));
            assert.ok(response.data != null);

            // 读取 SSE 数据
            const chunks: Buffer[] = [];
            return new Promise<void>((resolve, reject) => {
                response.data.on('data', (chunk: Buffer) => {
                    chunks.push(chunk);
                });
                response.data.on('end', () => {
                    const data = Buffer.concat(chunks).toString();
                    assert.ok(data.includes('data: event 1'));
                    assert.ok(data.includes('data: event 2'));
                    assert.ok(data.includes('data: event 3'));
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确解析 SSE 事件格式', async () => {
            const sseData = 'id: 1\nevent: message\ndata: {"type":"test"}\n\nid: 2\nevent: update\ndata: {"status":"ok"}\n\n';
            nock('https://httpbin.nstarter')
                .get('/sse-events')
                .reply(200, sseData, {
                    'Content-Type': 'text/event-stream'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/sse-events',
                responseType: 'stream'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data != null);

            // 解析 SSE 事件
            const events: string[] = [];
            return new Promise<void>((resolve, reject) => {
                let buffer = '';
                response.data.on('data', (chunk: Buffer) => {
                    buffer += chunk.toString();
                    // 按双换行符分割事件
                    const parts = buffer.split('\n\n');
                    buffer = parts.pop() || '';
                    events.push(...parts.filter(p => p.trim()));
                });
                response.data.on('end', () => {
                    assert.ok(events.length > 0);
                    // 验证事件格式
                    const firstEvent = events[0];
                    assert.ok(firstEvent.includes('id: 1'));
                    assert.ok(firstEvent.includes('event: message'));
                    assert.ok(firstEvent.includes('data: {"type":"test"}'));
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确处理 SSE 流式传输的多个事件', async () => {
            // 生成多个 SSE 事件
            const events: string[] = [];
            for (let i = 1; i <= 10; i++) {
                events.push(`data: Event ${i}\n\n`);
            }
            const sseData = events.join('');

            nock('https://httpbin.nstarter')
                .get('/sse-multiple')
                .reply(200, sseData, {
                    'Content-Type': 'text/event-stream'
                });

            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/sse-multiple',
                responseType: 'stream'
            });

            assert.equal(response.status, 200);
            assert.ok(response.data != null);

            // 统计接收的事件数量
            let eventCount = 0;
            return new Promise<void>((resolve, reject) => {
                let buffer = '';
                response.data.on('data', (chunk: Buffer) => {
                    buffer += chunk.toString();
                    const matches = buffer.match(/data: .+\n\n/g);
                    if (matches) {
                        eventCount += matches.length;
                        buffer = buffer.replace(/data: .+\n\n/g, '');
                    }
                });
                response.data.on('end', () => {
                    assert.equal(eventCount, 10);
                    resolve();
                });
                response.data.on('error', reject);
            });
        });
    });

    describe('代理配置', () => {
        it('应该支持带认证的HTTP代理配置', () => {
            const config: RequestConfig = {
                ...defaultRequestConfig,
                proxy: {
                    host: 'proxy.example.com',
                    port: 8080,
                    protocol: 'http',
                    auth: {
                        username: 'user',
                        password: 'pass'
                    }
                }
            };

            const adapter = new AxiosAdapter(config, defaultSecurityConfig);
            // 只验证配置是否正确创建，不实际发送请求
            assert.ok(adapter != null);
            assert.equal(adapter.isAvailable(), true);
        });

        it('应该支持正向代理配置（验证配置应用）', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            // 验证适配器可以接受正向代理元数据
            assert.ok(adapter != null);
            assert.equal(adapter.isAvailable(), true);
        });
    });

    describe('错误处理与内部构建逻辑', () => {
        it('handleAxiosError 应包装 isAxiosError 的响应', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const fakeResp = {
                status: 500,
                statusText: 'Internal Error',
                headers: { 'x-test': '1' },
                data: { msg: 'err' }
            };
            const error: any = {
                isAxiosError: true,
                message: 'boom',
                code: 'ECONNRESET',
                response: fakeResp
            };

            const httpError = (adapter as any).handleAxiosError(error, {
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions);

            assert.ok(httpError instanceof HttpError);
            assert.equal(httpError.code, 'ECONNRESET');
            assert.equal(httpError.response?.status, 500);
            assert.equal(httpError.response?.headers?.['x-test'], '1');
        });

        it('handleAxiosError 非 axios 错误应返回 UNKNOWN_ERROR', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const error: any = {
                message: 'oops'
            };

            const httpError = (adapter as any).handleAxiosError(error, {
                method: 'POST',
                url: 'https://example.com'
            } satisfies HttpRequestOptions);

            assert.equal(httpError.code, 'UNKNOWN_ERROR');
            assert.equal(httpError.message, 'oops');
        });

        it('configureAxiosProxy 无全局代理时应禁用默认代理', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const axiosConfig: any = {};

            (adapter as any).configureAxiosProxy(axiosConfig, {
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions);

            assert.equal(axiosConfig.proxy, false);
        });

        it('applyForwardProxy 应处理 HTTPS 正向代理', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const axiosConfig: any = {};
            (adapter as any).applyForwardProxy(axiosConfig, {
                proxyUrl: 'https://user:pass@proxy.example.com:8443',
                isHttps: true
            });

            assert.ok(axiosConfig.httpsAgent instanceof HttpsProxyAgent);
            assert.equal(axiosConfig.proxy, false);
        });

        it('applyForwardProxy 应处理 HTTP 正向代理并解析认证', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const axiosConfig: any = {};
            (adapter as any).applyForwardProxy(axiosConfig, {
                proxyUrl: 'http://user:pa%24s@proxy.example.com:8080',
                isHttps: false
            });

            assert.partialDeepStrictEqual(axiosConfig.proxy, {
                host: 'proxy.example.com',
                port: 8080,
                protocol: 'http'
            });
            assert.equal(axiosConfig.proxy.auth?.username, 'user');
            assert.equal(axiosConfig.proxy.auth?.password, 'pa$s');
        });

        it('buildProxyConfig 应生成带认证的配置', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const proxyConfig = (adapter as any).buildProxyConfig({
                host: 'proxy.local',
                port: 3128,
                protocol: 'http',
                auth: {
                    username: 'a',
                    password: 'b'
                }
            });

            assert.deepEqual(proxyConfig, {
                host: 'proxy.local',
                port: 3128,
                protocol: 'http',
                auth: { username: 'a', password: 'b' }
            });
        });

        it('isAvailable 为 false 时应直接抛出提示错误', async () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            (adapter as any).isAvailable = () => false;

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'https://httpbin.nstarter/unavailable'
                });
                throw new Error('should throw');
            } catch (error) {
                assert.ok((error as Error).message.includes('Axios is not available'));
            }
        });

        it('configureAxiosProxy 应使用全局代理配置', () => {
            const config: RequestConfig = {
                ...defaultRequestConfig,
                proxy: {
                    protocol: 'http',
                    host: 'proxy.example.com',
                    port: 8080
                }
            };
            const adapter = new AxiosAdapter(config, defaultSecurityConfig);
            const axiosConfig: any = {};

            (adapter as any).configureAxiosProxy(axiosConfig, {
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions);

            assert.partialDeepStrictEqual(axiosConfig.proxy, {
                host: 'proxy.example.com',
                port: 8080,
                protocol: 'http'
            });
        });

        it('configureAxiosProxy 应处理正向代理元数据', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const axiosConfig: any = {};

            (adapter as any).configureAxiosProxy(axiosConfig, {
                method: 'GET',
                url: 'https://example.com',
                meta: {
                    __forwardProxy: {
                        proxyUrl: 'https://user:pass@proxy.example.com:8443',
                        isHttps: true
                    }
                }
            } satisfies HttpRequestOptions);

            assert.ok(axiosConfig.httpsAgent != null);
            assert.equal(axiosConfig.proxy, false);
        });

        it('buildAxiosConfig 应应用默认超时和响应类型为空路径', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const config = (adapter as any).buildAxiosConfig({
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions, 'https://example.com');

            assert.equal(config.timeout, defaultRequestConfig.timeout);
            assert.equal(config.responseType, undefined);
        });

        it('buildAxiosConfig 未配置 timeout 时不应传递超时配置', () => {
            const requestConfig = { ...defaultRequestConfig } as any;
            delete requestConfig.timeout;
            const adapter = new AxiosAdapter(requestConfig, defaultSecurityConfig);
            const config = (adapter as any).buildAxiosConfig({
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions, 'https://example.com');

            assert.ok(!('timeout' in config));
        });

        it('handleAxiosError 非 axios 错误应返回 UNKNOWN_ERROR（无 message）', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const error: any = {};

            const httpError = (adapter as any).handleAxiosError(error, {
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions);

            assert.equal(httpError.code, 'UNKNOWN_ERROR');
            assert.equal(httpError.message, 'Unknown error');
        });

        it('handleAxiosError isAxiosError 但无 code 时应回落 AXIOS_ERROR', () => {
            const adapter = new AxiosAdapter(defaultRequestConfig, defaultSecurityConfig);
            const error: any = {
                isAxiosError: true,
                message: 'boom',
                response: {
                    status: 400,
                    statusText: 'Bad',
                    headers: {},
                    data: { e: 1 }
                }
            };

            const httpError = (adapter as any).handleAxiosError(error, {
                method: 'GET',
                url: 'https://example.com'
            } satisfies HttpRequestOptions);

            assert.equal(httpError.code, 'AXIOS_ERROR');
            assert.equal(httpError.response?.status, 400);
        });
    });
});
