/**
 * 集成测试
 * 注意：axios 使用 nock，undici 使用 MockAgent 进行 HTTP mock
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import nock from 'nock';
import {
    MockAgent,
    setGlobalDispatcher,
    getGlobalDispatcher
} from 'undici';
import {
    EClientAdapter,
    HttpError,
    NsHttpClient,
    SecurityError
} from 'nstarter-http-request';

describe('NsHttpClient Integration Tests', {
    timeout: 10000
}, () => {
    let mockAgent: MockAgent;
    let originalDispatcher: any;

    beforeEach(() => {
        // 保存原始 dispatcher
        originalDispatcher = getGlobalDispatcher();
        // 为 undici 设置 MockAgent
        mockAgent = new MockAgent();
        mockAgent.disableNetConnect();
        setGlobalDispatcher(mockAgent);
        // 为 nock 禁用网络连接，确保所有请求都被拦截
        nock.disableNetConnect();
    });

    afterEach(async () => {
        nock.cleanAll();
        nock.enableNetConnect(); // 恢复网络连接
        await mockAgent.close();
        // 恢复原始 dispatcher
        if (originalDispatcher) {
            setGlobalDispatcher(originalDispatcher);
        }
    });

    describe('Basic HTTP requests', () => {
        it('应该使用 axios 成功发送 GET 请求', async () => {
            nock('https://httpbin.nstarter')
                .get('/get')
                .reply(200, {
                    args: {},
                    headers: {},
                    url: 'https://httpbin.nstarter/get'
                });

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            const response = await client.get('https://httpbin.nstarter/get');
            assert.equal(response.status, 200);
            assert.ok(response.data != null);
        });

        it('应该使用 undici 成功发送 GET 请求', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/get',
                method: 'GET'
            }).reply(200, {
                args: {},
                headers: {},
                url: 'https://httpbin.nstarter/get'
            });

            const client = new NsHttpClient({
                adapter: EClientAdapter.undici,
                security: {
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            const response = await client.get('https://httpbin.nstarter/get');
            assert.equal(response.status, 200);
            assert.ok(response.data != null);
        });

        it('应该成功发送 POST 请求', async () => {
            nock('https://httpbin.nstarter')
                .post('/post', {
                    test: 'data'
                })
                .reply(200, {
                    json: { test: 'data' }
                });

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            const response = await client.post('https://httpbin.nstarter/post', {
                test: 'data'
            });
            assert.equal(response.status, 200);
            assert.ok(response.data != null);
        });
    });

    describe('Security validations', () => {
        it('应该阻止对回环地址的请求', async () => {
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableIpValidation: true,
                    enableDnsValidation: false,
                    allowPrivateIp: false
                },
                logging: { enabled: false }
            });

            await assert.rejects(client.get('http://127.0.0.1:8080'), SecurityError);
        });

        it('应该阻止对私有 IP 地址的请求', async () => {
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableIpValidation: true,
                    enableDnsValidation: false,
                    allowPrivateIp: false
                },
                logging: { enabled: false }
            });

            await assert.rejects(client.get('http://192.168.1.1'), SecurityError);
        });

        it('security: allow private addresses when configured', async () => {
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableIpValidation: true,
                    enableDnsValidation: false,
                    allowPrivateIp: true
                },
                logging: { enabled: false }
            });

            const endpoint = nock('http://192.168.1.1:8080')
                .get('/')
                .reply(200);
            const response = await client.get('http://192.168.1.1:8080');
            assert.equal(response.status, 200);
            endpoint.done();
        });

        it('应该强制执行白名单', async () => {
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    whitelist: ['httpbin.nstarter'],
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            await assert.rejects(client.get('https://google.com'), SecurityError);
        });

        it('应该强制执行黑名单', async () => {
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    blacklist: ['bad.example.com'],
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            await assert.rejects(client.get('https://bad.example.com'), SecurityError);
        });
    });

    describe('Error handling', () => {
        it('应该处理超时错误', async () => {
            nock('https://httpbin.nstarter')
                .get('/delay/5')
                .delayConnection(300)
                .reply(200);

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                request: { timeout: 100 }, // 100ms timeout
                logging: { enabled: false }
            });

            await assert.rejects(client.get('https://httpbin.nstarter/delay/5'), (error: any) => {
                assert.match(error.message, /timeout|aborted/i);
                return true;
            });
        });

        it('应该处理 404 错误', async () => {
            nock('https://httpbin.nstarter')
                .get('/status/404')
                .reply(404);

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            await assert.rejects(client.get('https://httpbin.nstarter/status/404'), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.status, 404);
                assert.equal(error.response?.status, 404);
                return true;
            });
        });

        it('应该处理网络错误', async () => {
            nock('http://nonexistent-domain-12345.com')
                .get('/')
                .replyWithError({ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' });

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                request: { timeout: 2000 }, // 设置2秒超时，防止测试超时
                logging: { enabled: false }
            });

            await assert.rejects(client.get('http://nonexistent-domain-12345.com'), (error: any) => {
                assert.ok(error.code != null);
                return true;
            });
        });
    });

    describe('Retry mechanism', () => {
        it('应该遵守最大重试次数', async () => {
            // 所有请求都返回 503
            const scope = nock('https://httpbin.nstarter')
                .get('/status/503')
                .times(4) // 初始请求 + 3次重试
                .reply(503);

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                request: {
                    retries: 3,
                    retryDelay: 100
                },
                logging: { enabled: false }
            });

            await assert.rejects(client.get('https://httpbin.nstarter/status/503'), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.status, 503);
                assert.equal(error.response?.status, 503);
                assert.equal(scope.isDone(), true);
                return true;
            });
        });
    });

    describe('Different adapters', () => {
        it('应该与 axios 适配器一起工作', async () => {
            nock('https://httpbin.nstarter')
                .get('/get')
                .reply(200, { adapter: 'axios' });

            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                security: {
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            const response = await client.get('https://httpbin.nstarter/get');
            assert.equal(response.status, 200);
            assert.equal(response.data.adapter, 'axios');
        });

        it('应该与 undici 适配器一起工作', async () => {
            const mockPool = mockAgent.get('https://httpbin.nstarter');
            mockPool.intercept({
                path: '/get',
                method: 'GET'
            }).reply(200, { adapter: 'undici' });

            const client = new NsHttpClient({
                adapter: EClientAdapter.undici,
                security: {
                    enableDnsValidation: false
                },
                logging: { enabled: false }
            });

            const response = await client.get('https://httpbin.nstarter/get');
            assert.equal(response.status, 200);
            assert.equal(response.data.adapter, 'undici');
        });
    });
});
