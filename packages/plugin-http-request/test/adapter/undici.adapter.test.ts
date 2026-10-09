/**
 * Undici 适配器测试
 * 使用 undici 官方的 MockAgent 进行 HTTP mock
 */

import { expect } from 'chai';
import {
    MockAgent,
    setGlobalDispatcher,
    getGlobalDispatcher,
    Agent,
    ProxyAgent
} from 'undici';
import {
    createServer,
    type Server
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { UndiciAdapter } from '../../src';
import { HttpError } from '../../src';
import type {
    RequestConfig,
    SecurityConfig
} from '../../src';

const startChunkedServer = async (
    intervalMs: number,
    chunks: string[]
): Promise<{ server: Server, url: string }> => {
    const server = createServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.flushHeaders();

        let index = 0;
        // 每个 chunk 的间隔都小于 bodyTimeout，用于验证 timeout 是否限制整次请求总耗时。
        const timer = setInterval(() => {
            res.write(chunks[index]);
            index += 1;
            if (index >= chunks.length) {
                clearInterval(timer);
                res.end();
            }
        }, intervalMs);
        res.on('close', () => clearInterval(timer));
    });

    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });

    const address = server.address() as AddressInfo;
    return {
        server,
        url: `http://127.0.0.1:${ address.port }/chunked`
    };
};

const stopServer = async (server: Server): Promise<void> => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => {
        server.close(() => resolve());
    });
};

const getSymbolValue = (target: object, description: string): any => {
    const symbol = Object.getOwnPropertySymbols(target)
        .find((item) => item.description === description);
    return symbol ? (target as any)[symbol] : undefined;
};

const getDispatcherOptions = (dispatcher: object): any => {
    return getSymbolValue(dispatcher, 'options');
};

const getProxyDispatcherOptions = (dispatcher: object): any => {
    return getDispatcherOptions(getSymbolValue(dispatcher, 'proxy agent'));
};

describe('UndiciAdapter', () => {
    let mockAgent: MockAgent;
    let originalDispatcher: any;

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

    beforeEach(() => {
        // 保存原始 dispatcher
        originalDispatcher = getGlobalDispatcher();
        // 创建 MockAgent 并设置为全局 dispatcher
        mockAgent = new MockAgent();
        mockAgent.disableNetConnect();
        setGlobalDispatcher(mockAgent);
    });

    afterEach(async () => {
        // 关闭 mock agent
        await mockAgent.close();
        // 恢复原始 dispatcher
        if (originalDispatcher) {
            setGlobalDispatcher(originalDispatcher);
        }
    });

    describe('构造函数和基础功能', () => {
        it('应该正确创建实例', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            expect(adapter).to.be.instanceOf(UndiciAdapter);
            expect(adapter.name).to.equal('undici');
        });

        it('应该检查 Undici 可用性', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            expect(adapter.isAvailable()).to.be.true;
        });
    });

    describe('HTTP GET 请求', () => {
        it('应该成功发送 GET 请求', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/get',
                method: 'GET'
            }).reply(200, {
                args: {},
                headers: { 'User-Agent': 'undici' },
                url: 'https://httpbin.nstarter/get'
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/get'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;
            expect(response.headers).to.be.an('object');
            expect(response.statusText).to.be.a('string');
        });

        it('应该正确处理查询参数', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/get?foo=bar&num=123&bool=true',
                method: 'GET'
            }).reply(200, {
                args: { foo: 'bar', num: '123', bool: 'true' },
                url: 'https://httpbin.nstarter/get?foo=bar&num=123&bool=true'
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/get',
                params: {
                    foo: 'bar',
                    num: 123,
                    bool: true
                }
            });

            expect(response.status).to.equal(200);
            const data = response.data as any;
            expect(data.args).to.exist;
            expect(data.args.foo).to.equal('bar');
            expect(data.args.num).to.equal('123');
            expect(data.args.bool).to.equal('true');
        });

        it('应该正确处理自定义请求头', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/headers',
                method: 'GET',
                headers: {
                    'x-custom-header': 'test-value',
                    'user-agent': 'test-agent'
                }
            }).reply(200, {
                headers: {
                    'X-Custom-Header': 'test-value',
                    'User-Agent': 'test-agent'
                }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/headers',
                headers: {
                    'X-Custom-Header': 'test-value',
                    'User-Agent': 'test-agent'
                }
            });

            expect(response.status).to.equal(200);
            const data = response.data as any;
            expect(data.headers).to.exist;
            expect(data.headers['X-Custom-Header']).to.equal('test-value');
        });
    });

    describe('HTTP POST 请求', () => {
        it('应该成功发送 POST 请求', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/post',
                method: 'POST',
                body: JSON.stringify({ test: 'data', number: 42 })
            }).reply(200, {
                json: { test: 'data', number: 42 }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post',
                body: {
                    test: 'data',
                    number: 42
                }
            });

            expect(response.status).to.equal(200);
            const data = response.data as any;
            expect(data.json).to.exist;
            expect(data.json.test).to.equal('data');
            expect(data.json.number).to.equal(42);
        });

        it('应该自动设置 Content-Type 为 JSON', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/post',
                method: 'POST',
                body: JSON.stringify({ test: 'data' })
            }).reply(200, {
                headers: { 'Content-Type': 'application/json' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post',
                body: { test: 'data' }
            });

            expect(response.status).to.equal(200);
            const data = response.data as any;
            expect(data.headers['Content-Type']).to.include('application/json');
        });

        it('应该正确处理字符串请求体', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/post',
                method: 'POST',
                body: 'plain text data'
            }).reply(200, {
                data: 'plain text data'
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post',
                body: 'plain text data',
                headers: {
                    'Content-Type': 'text/plain'
                }
            });

            expect(response.status).to.equal(200);
            const data = response.data as any;
            expect(data.data).to.equal('plain text data');
        });

        it('应该正确处理数组请求体', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/post-array',
                method: 'POST',
                body: JSON.stringify([{ test: 'data' }])
            }).reply(200, {
                json: [{ test: 'data' }]
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/post-array',
                body: [{ test: 'data' }]
            });

            expect(response.status).to.equal(200);
            const data = response.data as any;
            expect(data.json[0].test).to.equal('data');
        });

        it('应该保留 URLSearchParams 请求体', async () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const body = new URLSearchParams({
                name: 'nstarter',
                type: 'http'
            });
            const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
            const preparedBody = (adapter as any).prepareBody(body, headers);

            expect(preparedBody).to.equal(body);
            expect(headers['Content-Type']).to.equal('application/x-www-form-urlencoded');
        });

        it('应该保留 Buffer 请求体', () => {
            const body = Buffer.from('buffer data');
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const preparedBody = (adapter as any).prepareBody(body, {});

            expect(preparedBody).to.equal(body);
        });

        it('应该保留流式请求体', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const body = Readable.from(['stream data']);
            const preparedBody = (adapter as any).prepareBody(body, {});

            expect(preparedBody).to.equal(body);
        });

        it('应该保留类实例请求体', () => {
            class CustomBody {
                name = 'custom';
            }

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const body = new CustomBody();
            const preparedBody = (adapter as any).prepareBody(body, {});

            expect(preparedBody).to.equal(body);
        });
    });

    describe('其他 HTTP 方法', () => {
        it('应该支持 PUT 请求', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/put',
                method: 'PUT',
                body: JSON.stringify({ update: 'data' })
            }).reply(200, {
                json: { update: 'data' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'PUT',
                url: 'https://httpbin.nstarter/put',
                body: { update: 'data' }
            });

            expect(response.status).to.equal(200);
        });

        it('应该支持 DELETE 请求', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/delete',
                method: 'DELETE'
            }).reply(200, {
                url: 'https://httpbin.nstarter/delete'
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'DELETE',
                url: 'https://httpbin.nstarter/delete'
            });

            expect(response.status).to.equal(200);
        });

        it('应该支持 PATCH 请求', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/patch',
                method: 'PATCH',
                body: JSON.stringify({ patch: 'data' })
            }).reply(200, {
                json: { patch: 'data' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'PATCH',
                url: 'https://httpbin.nstarter/patch',
                body: { patch: 'data' }
            });

            expect(response.status).to.equal(200);
        });
    });

    describe('响应类型处理', () => {
        it('应该正确处理 JSON 响应', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/json',
                method: 'GET'
            }).reply(200, {
                slideshow: {
                    author: 'Yours Truly',
                    title: 'Sample Slide Show'
                }
            }, {
                headers: { 'content-type': 'application/json' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/json',
                responseType: 'json'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.be.an('object');
        });

        it('responseType 为 json 时应该兼容 200 空响应体', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/empty-json',
                method: 'POST'
            }).reply(200);

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'POST',
                url: 'https://httpbin.nstarter/empty-json',
                responseType: 'json'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.equal('');
        });

        it('responseType 为 json 时应该兼容非 JSON 文本响应', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/invalid-json',
                method: 'GET'
            }).reply(200, 'not json', {
                headers: { 'content-type': 'application/json' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/invalid-json',
                responseType: 'json'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.equal('not json');
        });

        it('应该正确处理文本响应', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/html',
                method: 'GET'
            }).reply(200, '<!DOCTYPE html><html><body><h1>Test HTML</h1></body></html>', {
                headers: { 'content-type': 'text/html' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/html',
                responseType: 'text'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.be.a('string');
            expect(response.data).to.include('html');
        });

        it('响应体超过 maxResponseBodySize 时应该抛出 HttpError', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/large-text',
                method: 'GET'
            }).reply(200, 'x'.repeat(20), {
                headers: { 'content-type': 'text/plain' }
            });

            const adapter = new UndiciAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: 10
            }, defaultSecurityConfig);

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'https://httpbin.nstarter/large-text',
                    responseType: 'text'
                });
                expect.fail('应该抛出响应体超限错误');
            } catch (error: any) {
                expect(error).to.be.instanceOf(HttpError);
                expect(error.code).to.equal('ERR_BAD_RESPONSE');
                expect(error.message).to.equal('maxContentLength size of 10 exceeded');
                expect(error.status).to.equal(200);
            }
        });

        it('maxResponseBodySize 为 null 时不应误判响应体超限', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/small-text',
                method: 'GET'
            }).reply(200, 'ok', {
                headers: { 'content-type': 'text/plain' }
            });

            const adapter = new UndiciAdapter({
                ...defaultRequestConfig,
                maxResponseBodySize: null
            } as any, defaultSecurityConfig);

            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/small-text',
                responseType: 'text'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.equal('ok');
        });

        it('应该正确处理非 JSON 文本为文本', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/html',
                method: 'GET'
            }).reply(200, '<!DOCTYPE html><html><body><h1>Test</h1></body></html>', {
                headers: { 'content-type': 'text/html' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/html'
            });

            expect(response.status).to.equal(200);
            // 默认应该尝试解析为 JSON，失败后返回文本
            expect(response.data).to.exist;
        });
    });

    describe('HTTP 状态码处理', () => {
        it('应该正确处理 200 OK', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/status/200',
                method: 'GET'
            }).reply(200);

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/status/200'
            });

            expect(response.status).to.equal(200);
            expect(response.statusText).to.equal('OK');
        });

        it('应该正确处理 404 Not Found', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/status/404',
                method: 'GET'
            }).reply(404);

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'https://httpbin.nstarter/status/404'
                });
                expect.fail('应该抛出 404 错误');
            } catch (error: any) {
                expect(error).to.be.instanceOf(HttpError);
                expect(error.status).to.equal(404);
                expect(error.response?.status).to.equal(404);
            }
        });

        it('应该正确处理 500 Internal Server Error', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/status/500',
                method: 'GET'
            }).reply(500);

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'https://httpbin.nstarter/status/500'
                });
                expect.fail('应该抛出 500 错误');
            } catch (error: any) {
                expect(error).to.be.instanceOf(HttpError);
                expect(error.status).to.equal(500);
                expect(error.response?.status).to.equal(500);
                expect(error.code).to.equal('ERR_BAD_RESPONSE');
            }
        });
    });

    describe('重定向处理', () => {
        it('应该把 3xx 交回调用方', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/redirect/1',
                method: 'GET'
            }).reply(302, '', {
                headers: {
                    location: 'https://httpbin.nstarter/get'
                }
            });

            const adapter = new UndiciAdapter({
                ...defaultRequestConfig,
                maxRedirects: 0
            }, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/redirect/1'
            });

            expect(response.status).to.equal(302);
            expect(response.headers.location).to.equal('https://httpbin.nstarter/get');
        });

        it('应该把 304 交回调用方', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/cached',
                method: 'GET'
            }).reply(304, '');

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/cached'
            });

            expect(response.status).to.equal(304);
        });
    });

    describe('超时处理', () => {
        it('应该在超时时抛出错误', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            // 使用 replyWithError 模拟超时错误
            const timeoutError = new Error('Request timeout');
            (timeoutError as any).code = 'UND_ERR_HEADERS_TIMEOUT';

            mockPool.intercept({
                path: '/delay/10',
                method: 'GET'
            }).replyWithError(timeoutError);

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'https://httpbin.nstarter/delay/10',
                    timeout: 1000 // 1秒超时
                });
                expect.fail('应该抛出超时错误');
            } catch (error: any) {
                expect(error).to.be.instanceOf(HttpError);
                expect(error.message).to.match(/timeout|Timeout/i);
            }
        });

        it('非流式响应应该按 timeout 限制整次请求总耗时', async () => {
            setGlobalDispatcher(originalDispatcher);
            const { server, url } = await startChunkedServer(50, ['a', 'b', 'c', 'd']);
            const adapter = new UndiciAdapter({
                ...defaultRequestConfig,
                timeout: 90
            }, defaultSecurityConfig);
            const started = Date.now();

            try {
                await adapter.request({
                    method: 'GET',
                    url,
                    responseType: 'text'
                });
                expect.fail('应该抛出整次请求超时错误');
            } catch (error: any) {
                expect(Date.now() - started).to.be.lessThan(1000);
                expect(error).to.be.instanceOf(HttpError);
                expect(error.code).to.equal('ECONNABORTED');
                expect(error.message).to.equal('timeout of 90ms exceeded');
            } finally {
                await stopServer(server);
            }
        });
    });

    describe('错误处理', () => {
        it('应该正确处理网络错误', async () => {
            const mockPool = mockAgent.get('http://this-domain-absolutely-does-not-exist-12345.com');
            mockPool.intercept({
                path: '/',
                method: 'GET'
            }).replyWithError(new Error('getaddrinfo ENOTFOUND'));

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'http://this-domain-absolutely-does-not-exist-12345.com',
                    timeout: 3000
                });
                expect.fail('应该抛出网络错误');
            } catch (error: any) {
                expect(error).to.be.instanceOf(HttpError);
            }
        });
    });

    // 保留其他测试（配置更新、日志等）
    describe('配置更新', () => {
        it('应该支持更新配置', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            adapter.updateConfig({ timeout: 3000 });
            expect(adapter).to.exist;
        });

        it('应该支持设置日志记录器', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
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
            expect(adapter).to.exist;
        });
    });

    describe('流式响应处理', () => {
        it('应该支持流式响应', async () => {
            const testData = 'This is a stream response\nLine 2\nLine 3';
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/stream',
                method: 'GET'
            }).reply(200, testData, {
                headers: { 'content-type': 'text/plain' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/stream',
                responseType: 'stream'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;
            // 检查返回的是流对象
            expect(response.data).to.have.property('on');
            expect(response.data).to.have.property('read');

            // 读取流数据
            const chunks: Buffer[] = [];
            return new Promise<void>((resolve, reject) => {
                response.data.on('data', (chunk: Buffer) => {
                    chunks.push(chunk);
                });
                response.data.on('end', () => {
                    const data = Buffer.concat(chunks).toString();
                    expect(data).to.equal(testData);
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('流式响应返回后不应被整次请求 timeout 中断', async () => {
            setGlobalDispatcher(originalDispatcher);
            const chunks = ['a', 'b', 'c', 'd'];
            const { server, url } = await startChunkedServer(50, chunks);
            const adapter = new UndiciAdapter({
                ...defaultRequestConfig,
                timeout: 90
            }, defaultSecurityConfig);

            try {
                const response = await adapter.request({
                    method: 'GET',
                    url,
                    responseType: 'stream'
                });

                const body = await new Promise<string>((resolve, reject) => {
                    const received: Buffer[] = [];
                    response.data.on('data', (chunk: Buffer) => received.push(chunk));
                    response.data.on('end', () => resolve(Buffer.concat(received).toString()));
                    response.data.on('error', reject);
                });

                expect(body).to.equal(chunks.join(''));
            } finally {
                await stopServer(server);
            }
        });

        it('应该正确处理大文件流式传输', async () => {
            // 生成较大的测试数据
            const largeData = 'x'.repeat(1024 * 100); // 100KB
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/large-stream',
                method: 'GET'
            }).reply(200, largeData, {
                headers: { 'content-type': 'application/octet-stream' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/large-stream',
                responseType: 'stream'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;

            // 读取流数据并验证大小
            let totalBytes = 0;
            return new Promise<void>((resolve, reject) => {
                response.data.on('data', (chunk: Buffer) => {
                    totalBytes += chunk.length;
                });
                response.data.on('end', () => {
                    expect(totalBytes).to.equal(largeData.length);
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确处理流式响应的错误', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/stream-error',
                method: 'GET'
            }).reply(200, 'partial data', {
                headers: { 'content-type': 'text/plain' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/stream-error',
                responseType: 'stream'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;

            // 模拟流错误
            return new Promise<void>((resolve) => {
                response.data.on('error', (error: Error) => {
                    expect(error).to.exist;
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
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/events',
                method: 'GET'
            }).reply(200, sseData, {
                headers: {
                    'content-type': 'text/event-stream',
                    'cache-control': 'no-cache',
                    'connection': 'keep-alive'
                }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/events',
                responseType: 'stream',
                headers: {
                    'Accept': 'text/event-stream'
                }
            });

            expect(response.status).to.equal(200);
            expect(response.headers['content-type']).to.include('text/event-stream');
            expect(response.data).to.exist;

            // 读取 SSE 数据
            const chunks: Buffer[] = [];
            return new Promise<void>((resolve, reject) => {
                response.data.on('data', (chunk: Buffer) => {
                    chunks.push(chunk);
                });
                response.data.on('end', () => {
                    const data = Buffer.concat(chunks).toString();
                    expect(data).to.include('data: event 1');
                    expect(data).to.include('data: event 2');
                    expect(data).to.include('data: event 3');
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确解析 SSE 事件格式', async () => {
            const sseData = 'id: 1\nevent: message\ndata: {"type":"test"}\n\nid: 2\nevent: update\ndata: {"status":"ok"}\n\n';
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/sse-events',
                method: 'GET'
            }).reply(200, sseData, {
                headers: { 'content-type': 'text/event-stream' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/sse-events',
                responseType: 'stream'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;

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
                    expect(events.length).to.be.greaterThan(0);
                    // 验证事件格式
                    const firstEvent = events[0];
                    expect(firstEvent).to.include('id: 1');
                    expect(firstEvent).to.include('event: message');
                    expect(firstEvent).to.include('data: {"type":"test"}');
                    resolve();
                });
                response.data.on('error', reject);
            });
        });

        it('应该正确处理 SSE 流式传输的多个事件', async () => {
            // 生成多个 SSE 事件
            const events: string[] = [];
            for (let i = 1; i <= 10; i++) {
                events.push(`data: Event ${ i }\n\n`);
            }
            const sseData = events.join('');

            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/sse-multiple',
                method: 'GET'
            }).reply(200, sseData, {
                headers: { 'content-type': 'text/event-stream' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/sse-multiple',
                responseType: 'stream'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;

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
                    expect(eventCount).to.equal(10);
                    resolve();
                });
                response.data.on('error', reject);
            });
        });
    });

    describe('响应类型处理', () => {
        it('应该正确处理 arraybuffer 响应', async () => {
            const testData = new Uint8Array([1, 2, 3, 4, 5]);
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/arraybuffer',
                method: 'GET'
            }).reply(200, Buffer.from(testData), {
                headers: { 'content-type': 'application/octet-stream' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/arraybuffer',
                responseType: 'arraybuffer'
            });

            expect(response.status).to.equal(200);
            expect(Buffer.isBuffer(response.data)).to.be.true;
            expect([...response.data]).to.deep.equal([...testData]);
        });

        it('应该正确处理 blob 响应', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/blob',
                method: 'GET'
            }).reply(200, 'test data', {
                headers: { 'content-type': 'text/plain' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/blob',
                responseType: 'blob'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.exist;
        });

        it('应该正确处理 application/x-www-form-urlencoded 响应（使用 text 类型）', async () => {
            // 对于 application/x-www-form-urlencoded 格式，应该使用 text 响应类型
            const formDataString = 'key=value&foo=bar';
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/formdata',
                method: 'GET'
            }).reply(200, formDataString, {
                headers: { 'content-type': 'application/x-www-form-urlencoded' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);

            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/formdata',
                responseType: 'text'
            });
            expect(response.status).to.equal(200);
            expect(response.data).to.be.a('string');
            expect(response.data).to.equal('key=value&foo=bar');
        });

        it('应该正确处理默认响应类型（自动解析JSON）', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/json',
                method: 'GET'
            }).reply(200, { test: 'data' }, {
                headers: { 'content-type': 'application/json' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/json'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.be.an('object');
            expect((response.data as any).test).to.equal('data');
        });

        it('应该正确处理默认响应类型（非JSON文本）', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/text',
                method: 'GET'
            }).reply(200, 'plain text', {
                headers: { 'content-type': 'text/plain' }
            });

            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const response = await adapter.request({
                method: 'GET',
                url: 'https://httpbin.nstarter/text'
            });

            expect(response.status).to.equal(200);
            expect(response.data).to.equal('plain text');
        });
    });

    describe('代理配置', () => {
        it('应该支持全局代理配置（验证配置应用）', () => {
            const config: RequestConfig = {
                ...defaultRequestConfig,
                proxy: {
                    host: 'proxy.example.com',
                    port: 8080,
                    protocol: 'http'
                }
            };

            const adapter = new UndiciAdapter(config, defaultSecurityConfig);
            // 只验证配置是否正确创建，不实际发送请求（因为代理地址不存在）
            expect(adapter).to.exist;
            expect(adapter.isAvailable()).to.be.true;
        });

        it('应该支持带认证的全局代理配置（验证配置应用）', () => {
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

            const adapter = new UndiciAdapter(config, defaultSecurityConfig);
            // 只验证配置是否正确创建
            expect(adapter).to.exist;
            expect(adapter.isAvailable()).to.be.true;
        });

        it('应该支持正向代理配置（验证配置应用）', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            // 验证适配器可以接受正向代理元数据
            expect(adapter).to.exist;
            expect(adapter.isAvailable()).to.be.true;
        });

        it('应该支持 rejectUnauthorized 为 false 的配置（验证配置应用）', () => {
            const securityConfig: SecurityConfig = {
                ...defaultSecurityConfig,
                rejectUnauthorized: false
            };

            const adapter = new UndiciAdapter(defaultRequestConfig, securityConfig);
            // 只验证配置是否正确创建
            expect(adapter).to.exist;
            expect(adapter.isAvailable()).to.be.true;
        });
    });

    describe('错误处理与 dispatcher 构建', () => {
        it('handleUndiciError 应包装错误并保留 code', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const httpError = (adapter as any).handleUndiciError(
                Object.assign(new Error('boom'), { code: 'UND_ERR' }),
                { method: 'GET', url: 'https://example.com' }
            );

            expect(httpError).to.be.instanceOf(HttpError);
            expect(httpError.code).to.equal('UND_ERR');
            expect(httpError.message).to.equal('boom');
        });

        it('rejectUnauthorized=false 时应创建 Agent', () => {
            const securityConfig: SecurityConfig = {
                ...defaultSecurityConfig,
                rejectUnauthorized: false
            };
            const adapter = new UndiciAdapter(defaultRequestConfig, securityConfig);
            const dispatcher = (adapter as any).buildDispatcher({ method: 'GET', url: 'https://httpbin.nstarter' });

            expect(dispatcher).to.be.instanceOf(Agent);
        });

        it('未配置 timeout 且 rejectUnauthorized=false 时应禁用 Agent 建连超时', () => {
            const securityConfig: SecurityConfig = {
                ...defaultSecurityConfig,
                rejectUnauthorized: false
            };
            const config = { ...defaultRequestConfig } as any;
            delete config.timeout;
            const adapter = new UndiciAdapter(config, securityConfig);
            const dispatcher = (adapter as any).buildDispatcher({ method: 'GET', url: 'https://httpbin.nstarter' });

            expect(dispatcher).to.be.instanceOf(Agent);
            expect(getDispatcherOptions(dispatcher).connectTimeout).to.equal(0);
        });

        it('全局代理配置时应创建 ProxyAgent', () => {
            const config: RequestConfig = {
                ...defaultRequestConfig,
                proxy: {
                    protocol: 'http',
                    host: 'proxy.example.com',
                    port: 8080
                }
            };
            const adapter = new UndiciAdapter(config, defaultSecurityConfig);
            const dispatcher = (adapter as any).buildDispatcher({ method: 'GET', url: 'https://httpbin.nstarter' });

            expect(dispatcher).to.be.instanceOf(ProxyAgent);
        });

        it('未配置 timeout 且使用全局代理时应禁用 ProxyAgent 建连超时', () => {
            const config = {
                ...defaultRequestConfig,
                proxy: {
                    protocol: 'http',
                    host: 'proxy.example.com',
                    port: 8080
                }
            } as any;
            delete config.timeout;
            const adapter = new UndiciAdapter(config, defaultSecurityConfig);
            const dispatcher = (adapter as any).buildDispatcher({ method: 'GET', url: 'https://httpbin.nstarter' });

            expect(dispatcher).to.be.instanceOf(ProxyAgent);
            expect(getProxyDispatcherOptions(dispatcher).connectTimeout).to.equal(0);
        });

        it('正向代理元数据应覆盖全局代理配置', () => {
            const config: RequestConfig = {
                ...defaultRequestConfig,
                proxy: {
                    protocol: 'http',
                    host: 'proxy.example.com',
                    port: 8080
                }
            };
            const adapter = new UndiciAdapter(config, defaultSecurityConfig);
            const dispatcher = (adapter as any).buildDispatcher({
                method: 'GET',
                url: 'https://httpbin.nstarter',
                meta: {
                    __forwardProxy: {
                        proxyUrl: 'http://forward.proxy:8888'
                    }
                }
            });

            expect(dispatcher).to.be.instanceOf(ProxyAgent);
        });

        it('isAvailable 为 false 时应直接抛出提示错误', async () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            (adapter as any).isAvailable = () => false;

            try {
                await adapter.request({
                    method: 'GET',
                    url: 'https://httpbin.nstarter/unavailable'
                });
                throw new Error('should throw');
            } catch (error) {
                expect((error as Error).message).to.include('Undici is not available');
            }
        });

        it('readResponseBody 在 formdata 读取失败时应抛出包装错误', async () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const fakeResponse: any = {
                body: {
                    formData: async () => { throw new Error('no formdata'); }
                },
                headers: {}
            };

            try {
                await (adapter as any).readResponseBody(fakeResponse, 'formdata');
                throw new Error('should throw');
            } catch (error) {
                expect((error as Error).message).to.include('Failed to read response body');
                expect((error as Error).message).to.include('no formdata');
            }
        });

        it('全局代理含认证时应编码账号密码', () => {
            const config: RequestConfig = {
                ...defaultRequestConfig,
                proxy: {
                    protocol: 'http',
                    host: 'proxy.example.com',
                    port: 8080,
                    auth: {
                        username: 'user name',
                        password: 'p@ss'
                    }
                }
            };
            const adapter = new UndiciAdapter(config, defaultSecurityConfig);
            const dispatcher = (adapter as any).buildDispatcher({ method: 'GET', url: 'https://httpbin.nstarter' });

            expect(dispatcher).to.be.instanceOf(ProxyAgent);
        });

        it('prepareHeaders 应将数字转为字符串', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const headers = (adapter as any).prepareHeaders({ num: 1 });
            expect(headers.num).to.equal('1');
        });

        it('buildUndiciOptions 应包含 dispatcher', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const dispatcher: any = {};
            const options = (adapter as any).buildUndiciOptions(
                { method: 'GET', url: 'https://api.test' },
                {},
                undefined,
                dispatcher
            );
            expect((options as any).dispatcher).to.equal(dispatcher);
        });

        it('buildUndiciOptions 未配置 timeout 时应禁用 undici 阶段超时', () => {
            const requestConfig = { ...defaultRequestConfig } as any;
            delete requestConfig.timeout;
            const adapter = new UndiciAdapter(requestConfig, defaultSecurityConfig);
            const options = (adapter as any).buildUndiciOptions(
                { method: 'GET', url: 'https://api.test' },
                {},
                undefined
            );

            expect((options as any).headersTimeout).to.equal(0);
            expect((options as any).bodyTimeout).to.equal(0);
            expect((options as any).signal).to.be.undefined;
        });

        it('handleUndiciError 无 code 时应使用 UNDICI_ERROR', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const err = (adapter as any).handleUndiciError(new Error('oops'), {
                method: 'GET',
                url: 'https://api.test'
            });
            expect(err.code).to.equal('UNDICI_ERROR');
        });

        it('getStatusText 未知状态码应返回 Unknown', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const text = (adapter as any).getStatusText(777);
            expect(text).to.equal('Unknown');
        });

        it('handleUndiciError 非 Error 对象应返回默认消息', () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const err = (adapter as any).handleUndiciError('boom', {
                method: 'GET',
                url: 'https://api.test'
            });
            expect(err.message).to.equal('Undici request failed');
            expect(err.code).to.equal('UNDICI_ERROR');
        });

        it('readResponseBody default 分支抛错时应包装错误', async () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const fakeResponse: any = {
                body: {
                    text: async () => { throw new Error('text fail'); }
                },
                headers: {}
            };

            try {
                await (adapter as any).readResponseBody(fakeResponse, undefined);
                throw new Error('should throw');
            } catch (error) {
                expect((error as Error).message).to.include('Failed to read response body');
                expect((error as Error).message).to.include('text fail');
            }
        });

        it('readResponseBody text 分支抛错时应包装错误', async () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const fakeResponse: any = {
                body: {
                    text: async () => { throw new Error('text error'); }
                },
                headers: {}
            };

            try {
                await (adapter as any).readResponseBody(fakeResponse, 'text');
                throw new Error('should throw');
            } catch (error) {
                expect((error as Error).message).to.include('text error');
            }
        });

        it('readResponseBody blob 分支抛错时应包装错误', async () => {
            const adapter = new UndiciAdapter(defaultRequestConfig, defaultSecurityConfig);
            const fakeResponse: any = {
                body: {
                    blob: async () => { throw new Error('blob error'); }
                },
                headers: {}
            };

            try {
                await (adapter as any).readResponseBody(fakeResponse, 'blob');
                throw new Error('should throw');
            } catch (error) {
                expect((error as Error).message).to.include('blob error');
            }
        });
    });
});
