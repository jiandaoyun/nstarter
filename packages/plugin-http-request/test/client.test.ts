/**
 * NsHttpClient 核心测试
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import { mockDnsResolution } from './security/mock-dns-resolution.js';
import assert from 'node:assert/strict';
import * as sinon from 'sinon';
import {
    AxiosAdapter,
    DnsValidator,
    EClientAdapter,
    HttpError,
    NsHttpClient,
    SecurityError,
    SsrfGuard,
    UndiciAdapter
} from 'nstarter-http-request';
import type {
    PartialHttpClientConfig,
    HttpResponse,
    HttpRequestOptions,
    IForwardProxy
} from 'nstarter-http-request';
import { PassThrough, Readable } from 'stream';
import {
    createServer,
    type Server
} from 'node:http';
import type { AddressInfo } from 'node:net';

describe('NsHttpClient', () => {
    let sandbox: sinon.SinonSandbox;

    beforeEach(() => {
        sandbox = sinon.createSandbox();
    });

    afterEach(() => {
        sandbox.restore();
    });

    describe('构造函数', () => {
        it('应该使用默认配置创建客户端', () => {
            const client = new NsHttpClient();
            assert.ok(client instanceof NsHttpClient);
        });

        it('应该使用自定义配置创建客户端', () => {
            const config: PartialHttpClientConfig = {
                adapter: EClientAdapter.axios,
                request: {
                    timeout: 3000
                },
                logging: {
                    enabled: false
                }
            };

            const client = new NsHttpClient(config);
            assert.ok(client != null);
        });

        it('应该初始化所有内部组件', () => {
            const client = new NsHttpClient({
                logging: { enabled: false }
            });

            assert.ok(client != null);
            assert.equal(client.getDnsCacheSize(), 0);
        });

        it('应该在适配器不可用时抛出错误', () => {
            // Mock adapter isAvailable to return false
            const axiosStub = sandbox.stub(AxiosAdapter.prototype, 'isAvailable').returns(false);

            assert.throws(() => {
                new NsHttpClient({ adapter: EClientAdapter.axios });
            }, /not available/);

            axiosStub.restore();
        });
    });

    describe('fromHttpClientConfig', () => {
        it('应该通过静态方法创建客户端', () => {
            const client = NsHttpClient.fromHttpClientConfig({
                logging: { enabled: false }
            });

            assert.ok(client instanceof NsHttpClient);
        });

        it('应该支持无参数调用', () => {
            const client = NsHttpClient.fromHttpClientConfig();
            assert.ok(client instanceof NsHttpClient);
        });
    });

    describe('withAdapter', () => {
        it('应该切换到指定的适配器', () => {
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                logging: { enabled: false }
            });

            client.withAdapter(EClientAdapter.undici);
            assert.ok(client != null);
        });

        it('应该支持链式调用', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const result = client
                .withAdapter(EClientAdapter.axios)
                .withAdapter(EClientAdapter.undici);

            assert.equal(result, client);
        });
    });

    describe('withForwardProxy', () => {
        it('应该配置正向代理', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['localhost', '127.0.0.1']
            };

            client.withForwardProxy(proxy);
            assert.ok(client != null);
        });

        it('应该支持链式调用', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['localhost', '127.0.0.1']
            };

            const result = client.withForwardProxy(proxy);
            assert.equal(result, client);
        });

        it('应该记录代理配置日志', () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: () => {
                        },
                        info: (...args) => logs.push({ level: 'info', args }),
                        warn: () => {
                        },
                        error: () => {
                        }
                    }
                }
            });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['localhost']
            };

            client.withForwardProxy(proxy);

            const proxyLog = logs.find(log =>
                log.args[0]?.includes?.('Forward proxy') ||
                log.args[0] === 'Forward proxy configured'
            );
            assert.ok(proxyLog != null);
        });
    });

    describe('request', () => {
        it('应该成功发送HTTP请求', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            // Mock adapter.request
            const mockResponse: HttpResponse = {
                status: 200,
                statusText: 'OK',
                headers: {},
                data: { success: true },
                config: { method: 'GET', url: 'https://example.com' }
            };

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves(mockResponse);

            const response = await client.request({
                method: 'GET',
                url: 'https://example.com'
            });

            assert.equal(response.status, 200);
            assert.deepEqual(response.data, { success: true });
        });

        it('应该进行SSRF安全验证', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableIpValidation: true,
                    allowPrivateIp: false
                }
            });

            // Mock adapter to never be called
            const adapterStub = sandbox.stub(AxiosAdapter.prototype, 'request');

            await assert.rejects(client.request({
                method: 'GET',
                url: 'http://127.0.0.1'
            }), (error) => {
                assert.ok(error instanceof SecurityError);
                assert.equal(adapterStub.called, false);
                return true;
            });
        });

        it('应该在URL安全验证失败时抛出错误', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    blacklist: ['bad.example.com']
                }
            });

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://bad.example.com'
            }), SecurityError);
        });

        it('DNS 校验不应该自动补充 Host 头', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: true,
                    enableIpValidation: false
                }
            });

            const request = sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options) => {
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            // 即使 DNS 校验得到了安全 IP，也不能覆盖运行时按 URL 生成的 Host。
            sandbox.stub(SsrfGuard.prototype, 'validateAndGetSafeUrl').resolves({
                safeUrl: 'https://example.com',
                result: {
                    passed: true,
                    originalUrl: 'https://example.com',
                    hostname: 'example.com',
                    resolvedIps: ['93.184.216.34'],
                    safeIp: '93.184.216.34'
                }
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com'
            });

            const [capturedOptions] = request.firstCall.args;
            assert.equal(Object.keys(capturedOptions.headers || {}).filter(key => key.toLowerCase() === 'host').length, 0);
        });

        it('应该保留调用方已传 Host 头', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: true,
                    enableIpValidation: false
                }
            });

            const capturedOptionsList: HttpRequestOptions[] = [];
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptionsList.push(options);
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            sandbox.stub(SsrfGuard.prototype, 'validateAndGetSafeUrl').resolves({
                safeUrl: 'https://example.com',
                result: {
                    passed: true,
                    originalUrl: 'https://example.com',
                    hostname: 'example.com',
                    resolvedIps: ['93.184.216.34'],
                    safeIp: '93.184.216.34'
                }
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com',
                headers: {
                    host: 'callback.example.com'
                }
            });
            await client.request({
                method: 'GET',
                url: 'https://example.com',
                headers: {
                    Host: 'callback.example.com'
                }
            });

            for (const capturedOptions of capturedOptionsList) {
                const headerKeys = Object.keys(capturedOptions.headers || {});
                assert.equal(headerKeys.filter(key => key.toLowerCase() === 'host').length, 1);
                assert.equal((capturedOptions.headers?.host || capturedOptions.headers?.Host), 'callback.example.com');
            }
        });

        it('应该记录请求和响应日志', async () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logRequestBody: true,
                    logResponseBody: true,
                    logger: {
                        debug: (...args) => logs.push({ level: 'debug', args }),
                        info: (...args) => logs.push({ level: 'info', args }),
                        warn: () => {
                        },
                        error: () => {
                        }
                    }
                }
            });

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: { result: 'success' },
                config: { method: 'POST', url: 'https://example.com' }
            });

            await client.request({
                method: 'POST',
                url: 'https://example.com',
                body: { test: 'data' }
            });

            const successLog = logs.find(log =>
                log.args[0]?.includes?.('HTTP request succeeded') ||
                log.args[0] === 'HTTP request succeeded: POST https://example.com'
            );

            assert.ok(successLog != null);
            assert.equal(successLog?.args[1].method, 'POST');
            assert.ok('duration' in successLog?.args[1]);
        });

        it('应该在请求失败时记录错误日志', async () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: () => {
                        },
                        info: () => {
                        },
                        warn: () => {
                        },
                        error: (...args) => logs.push({ level: 'error', args })
                    }
                }
            });

            const testError = new Error('Network error');
            sandbox.stub(AxiosAdapter.prototype, 'request').rejects(testError);

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://example.com'
            }), (error) => {
                assert.equal(error, testError);
                return true;
            });

            const errorLog = logs.find(log =>
                log.args[0]?.includes?.('HTTP request failed')
            );

            assert.ok(errorLog != null);
            assert.equal(errorLog?.args[1].method, 'GET');
            assert.ok('error' in errorLog?.args[1]);
        });

        it('应该应用正向代理配置', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: []
            };

            client.withForwardProxy(proxy);

            let capturedOptions: HttpRequestOptions | null = null;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com'
            });

            assert.ok(capturedOptions != null);
            assert.ok((capturedOptions as unknown as HttpRequestOptions)?.meta?.__forwardProxy != null);
            assert.equal((capturedOptions as unknown as HttpRequestOptions)?.meta?.__forwardProxy?.isHttps, true);
        });

        it('走正向代理时应跳过目标域名本机 DNS 校验', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: true,
                    enableIpValidation: true,
                    allowPrivateIp: false
                }
            });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: []
            };

            client.withForwardProxy(proxy);

            const dnsStub = sandbox.stub(DnsValidator.prototype, 'resolveAndValidate')
                .rejects(new Error('不应解析目标域名'));
            let capturedOptions: HttpRequestOptions | null = null;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://proxy-only.example.test'
            });

            assert.equal(dnsStub.called, false);
            assert.partialDeepStrictEqual((capturedOptions as unknown as HttpRequestOptions)?.meta?.__forwardProxy, {
                proxyUrl: 'https://proxy.example.com:8443',
                isHttps: true,
                protocol: 'https:'
            });
        });

        it('命中 no_proxy 时应保留目标域名本机 DNS 校验', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: true,
                    enableIpValidation: true,
                    allowPrivateIp: false
                }
            });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['example.com']
            };

            client.withForwardProxy(proxy);

            const dnsStub = sandbox.stub(DnsValidator.prototype, 'resolveAndValidate').resolves({
                dnsResult: {
                    hostname: 'example.com',
                    addresses: ['93.184.216.34'],
                    timestamp: Date.now(),
                    ttl: 60000
                },
                allValid: true,
                invalidIps: []
            });
            let capturedOptions: HttpRequestOptions | null = null;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com'
            });

            assert.equal(dnsStub.calledOnceWith('example.com', false), true);
            assert.equal((capturedOptions as unknown as HttpRequestOptions)?.meta?.__forwardProxy, undefined);
        });

        it('走正向代理时仍应拦截不安全的 IP 字面量目标', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: true,
                    enableIpValidation: true,
                    allowPrivateIp: false
                }
            });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: []
            };

            client.withForwardProxy(proxy);

            const dnsStub = sandbox.stub(DnsValidator.prototype, 'resolveAndValidate');
            const adapterStub = sandbox.stub(AxiosAdapter.prototype, 'request');

            await assert.rejects(client.request({
                method: 'GET',
                url: 'http://127.0.0.1'
            }), (error) => {
                assert.ok(error instanceof SecurityError);
                assert.equal(dnsStub.called, false);
                assert.equal(adapterStub.called, false);
                return true;
            });
        });

        it('应该跳过no_proxy列表中的域名', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: false,
                    enableIpValidation: false,
                    allowPrivateIp: true
                }
            });

            const proxy: IForwardProxy = {
                enabled: true,
                https_proxy: 'https://proxy.example.com:8443',
                http_proxy: 'http://proxy.example.com:8080',
                no_proxy: ['example.com', '.internal.com']
            };

            client.withForwardProxy(proxy);

            let capturedOptions: HttpRequestOptions | null = null;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'http://example.com'
            });

            // 应该不包含代理配置
            assert.equal((capturedOptions as unknown as HttpRequestOptions)?.meta?.__forwardProxy, undefined);
        });

        it('应该处理正向代理未配置URL的情况', async () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: (...args) => logs.push({ level: 'debug', args }),
                        info: () => {},
                        warn: (...args) => logs.push({ level: 'warn', args }),
                        error: () => {}
                    }
                }
            });

            const proxy: IForwardProxy = {
                enabled: true,
                http_proxy: undefined as any,
                https_proxy: undefined as any,
                no_proxy: []
            };

            client.withForwardProxy(proxy);

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: {},
                config: { method: 'GET', url: 'http://example.com' }
            });

            await client.request({
                method: 'GET',
                url: 'http://example.com'
            });

            const warnLog = logs.find(log => 
                log.level === 'warn' && 
                log.args[0]?.includes?.('proxy URL not configured')
            );
            assert.ok(warnLog != null);
        });

        it('应该处理正向代理禁用的情况', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const proxy: IForwardProxy = {
                enabled: false,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: []
            };

            client.withForwardProxy(proxy);

            let capturedOptions: HttpRequestOptions | null = null;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com'
            });

            // 代理禁用时不应该包含代理配置
            assert.equal((capturedOptions as unknown as HttpRequestOptions)?.meta?.__forwardProxy, undefined);
        });

        it('应该正确截断过长的请求体', async () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logRequestBody: true,
                    bodyMaxLength: 10,
                    logger: {
                        debug: () => {
                        },
                        info: (...args) => logs.push({ level: 'info', args }),
                        warn: () => {
                        },
                        error: () => {
                        }
                    }
                }
            });

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: {},
                config: { method: 'POST', url: 'https://example.com' }
            });

            await client.request({
                method: 'POST',
                url: 'https://example.com',
                body: 'This is a very long request body that should be truncated'
            });

            const successLog = logs.find(log =>
                log.args[0]?.includes?.('HTTP request succeeded')
            );

            if (successLog && successLog.args[1]?.requestBody) {
                const loggedBody = successLog.args[1].requestBody;
                assert.ok(loggedBody.includes('(truncated)'));
            }
        });

        it('应该正确处理Buffer类型的请求体', async () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logRequestBody: true,
                    logger: {
                        debug: () => {
                        },
                        info: (...args) => logs.push({ level: 'info', args }),
                        warn: () => {
                        },
                        error: () => {
                        }
                    }
                }
            });

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: {},
                config: { method: 'POST', url: 'https://example.com' }
            });

            const buffer = Buffer.from('test data');
            await client.request({
                method: 'POST',
                url: 'https://example.com',
                body: buffer
            });

            const successLog = logs.find(log =>
                log.args[0]?.includes?.('HTTP request succeeded')
            );

            assert.ok(successLog != null);
            // Buffer 应该被标记为特殊类型
            if (successLog && successLog.args[1]?.requestBody) {
                const loggedBody = successLog.args[1].requestBody;
                assert.ok(loggedBody.includes('# --- buffer'));
                assert.ok(loggedBody.includes('bytes'));
            }
        });

        it('应该处理流式响应的错误', async () => {
            const logs: any[] = [];
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: () => {},
                        info: () => {},
                        warn: () => {},
                        error: (...args) => logs.push({ level: 'error', args })
                    }
                }
            });

            const { Readable } = await import('stream');
            const errorStream = new Readable({
                read() {
                    this.emit('error', new Error('Stream read error'));
                }
            });

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: errorStream,
                config: { method: 'GET', url: 'https://example.com', responseType: 'stream' }
            });

            const response = await client.request({
                method: 'GET',
                url: 'https://example.com',
                responseType: 'stream'
            });

            assert.ok(response.data != null);

            // 等待流错误事件
            return new Promise<void>((resolve) => {
                response.data.on('error', () => {
                    const errorLog = logs.find(log => 
                        log.level === 'error' && 
                        log.args[0]?.includes?.('Stream read error')
                    );
                    assert.ok(errorLog != null);
                    resolve();
                });
            });
        });
    });

    describe('便捷方法', () => {
        beforeEach(() => {
            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: { success: true },
                config: { method: 'GET', url: 'https://example.com' }
            });
        });

        describe('get', () => {
            it('应该发送GET请求', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.get('https://example.com');

                assert.equal(response.status, 200);
            });

            it('应该支持查询参数', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.get('https://example.com', {
                    params: { foo: 'bar' }
                });

                assert.equal(response.status, 200);
            });
        });

        describe('post', () => {
            it('应该发送POST请求', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.post('https://example.com', { data: 'test' });

                assert.equal(response.status, 200);
            });

            it('应该支持没有body的POST请求', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.post('https://example.com');

                assert.equal(response.status, 200);
            });

            it('应该支持额外的选项', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.post('https://example.com', { data: 'test' }, {
                    headers: { 'X-Custom': 'header' }
                });

                assert.equal(response.status, 200);
            });
        });

        describe('put', () => {
            it('应该发送PUT请求', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.put('https://example.com', { data: 'test' });

                assert.equal(response.status, 200);
            });
        });

        describe('delete', () => {
            it('应该发送DELETE请求', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.delete('https://example.com');

                assert.equal(response.status, 200);
            });

            it('应该支持额外的选项', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.delete('https://example.com', {
                    headers: { 'Authorization': 'Bearer token' }
                });

                assert.equal(response.status, 200);
            });
        });

        describe('patch', () => {
            it('应该发送PATCH请求', async () => {
                const client = new NsHttpClient({ logging: { enabled: false } });
                const response = await client.patch('https://example.com', { data: 'test' });

                assert.equal(response.status, 200);
            });
        });
    });

    describe('DNS缓存管理', () => {
        it('应该清空DNS缓存', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const spy = sandbox.spy(SsrfGuard.prototype, 'clearDnsCache');

            client.clearDnsCache();

            assert.equal(spy.calledOnce, true);
        });

        it('应该返回DNS缓存大小', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const size = client.getDnsCacheSize();
            assert.equal(typeof size, 'number');
            assert.ok(size >= 0);
        });

        it('dns cache: clear cached addresses', async (t) => {
            mockDnsResolution(t.mock);
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableDnsValidation: true
                }
            });

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: {},
                config: { method: 'GET', url: 'https://example.com' }
            });

            await client.get('https://google.com');
            assert.equal(client.getDnsCacheSize(), 1);

            // 清空缓存
            client.clearDnsCache();

            // 验证缓存已清空
            assert.equal(client.getDnsCacheSize(), 0);
        });
    });

    describe('错误处理', () => {
        it('应该正确传播适配器错误', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            const testError = new Error('Adapter error');
            sandbox.stub(AxiosAdapter.prototype, 'request').rejects(testError);

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://example.com'
            }), (error) => {
                assert.equal(error, testError);
                return true;
            });
        });

        it('应该正确传播安全错误', async () => {
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    whitelist: ['allowed.com']
                }
            });

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://not-allowed.com'
            }), SecurityError);
        });
    });

    describe('边界情况', () => {
        it('应该处理null和undefined的请求体', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            sandbox.stub(AxiosAdapter.prototype, 'request').resolves({
                status: 200,
                statusText: 'OK',
                headers: {},
                data: {},
                config: { method: 'POST', url: 'https://example.com' }
            });

            const responseNull = await client.post('https://example.com', null);
            assert.equal(responseNull.status, 200);

            const responseUndefined = await client.post('https://example.com', undefined);
            assert.equal(responseUndefined.status, 200);
        });

        it('应该处理空字符串URL', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            await assert.rejects(client.request({
                method: 'GET',
                url: ''
            }), (error) => {
                assert.ok(error != null);
                return true;
            });
        });

        it('应该处理无效的URL格式', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            await assert.rejects(client.request({
                method: 'GET',
                url: 'not-a-valid-url'
            }), (error) => {
                assert.ok(error != null);
                return true;
            });
        });
    });

    describe('配置验证', () => {
        it('应该在配置无效时抛出错误', () => {
            assert.throws(() => {
                new NsHttpClient({
                    request: {
                        timeout: -1 // 无效的超时值
                    }
                });
            });
        });
    });

    describe('并发请求', () => {
        it('应该正确处理多个并发请求', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });

            let callCount = 0;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async () => {
                callCount++;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: { callCount },
                    config: { method: 'GET', url: 'https://example.com' }
                };
            });

            const promises = [
                client.get('https://example.com/1'),
                client.get('https://example.com/2'),
                client.get('https://example.com/3')
            ];

            const responses = await Promise.all(promises);

            assert.equal(responses.length, 3);
            assert.equal(callCount, 3);
        });
    });

    describe('W3C Trace Context traceparent 支持', () => {
        it('应该在请求头中添加有效的 traceparent', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            
            let capturedOptions: HttpRequestOptions | undefined;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com',
                traceparent
            });

            assert.ok(capturedOptions?.headers != null);
            assert.equal(capturedOptions?.headers?.traceparent, traceparent);
        });

        it('应该忽略无效的 traceparent', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            const invalidTraceparent = 'invalid-traceparent';
            
            let capturedOptions: HttpRequestOptions | undefined;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com',
                traceparent: invalidTraceparent
            });

            // 无效的 traceparent 不应该被添加到请求头
            assert.equal(capturedOptions?.headers?.traceparent, undefined);
        });

        it('应该支持在 GET 请求中使用 traceparent', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            
            let capturedOptions: HttpRequestOptions | undefined;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.get('https://example.com', { traceparent });

            assert.equal(capturedOptions?.headers?.traceparent, traceparent);
        });

        it('应该支持在 POST 请求中使用 traceparent', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            
            let capturedOptions: HttpRequestOptions | undefined;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.post('https://example.com', { data: 'test' }, { traceparent });

            assert.equal(capturedOptions?.headers?.traceparent, traceparent);
        });

        it('应该保留现有的 headers 并添加 traceparent', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
            const customHeaders = {
                'X-Custom-Header': 'custom-value',
                'Authorization': 'Bearer token123'
            };
            
            let capturedOptions: HttpRequestOptions | undefined;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com',
                headers: customHeaders,
                traceparent
            });

            assert.equal(capturedOptions?.headers?.traceparent, traceparent);
            assert.equal(capturedOptions?.headers?.['X-Custom-Header'], 'custom-value');
            assert.equal(capturedOptions?.headers?.Authorization, 'Bearer token123');
        });

        it('应该在没有 traceparent 时正常工作', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            
            let capturedOptions: HttpRequestOptions | undefined;
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                capturedOptions = options;
                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: {},
                    config: options
                };
            });

            await client.get('https://example.com');

            assert.equal(capturedOptions?.headers?.traceparent, undefined);
        });
    });

    describe('日志分支覆盖', () => {
        it('应优先使用自定义 httpLogger', () => {
            const customHttpLogger = { logSuccess: sandbox.spy(), logFailed: sandbox.spy() } as any;
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    httpLogger: customHttpLogger,
                    logger: {
                        debug: () => {},
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                }
            });

            assert.equal((client as any).httpLogger, customHttpLogger);
        });

        it('logResponse 在 httpLogger 缺失时直接返回', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            (client as any).httpLogger = undefined;

            assert.doesNotThrow(() => {
                (client as any).logResponse(
                    { method: 'GET', url: 'https://example.com' },
                    { status: 200, statusText: 'OK', headers: {}, data: '', config: { method: 'GET', url: 'https://example.com' } },
                    10
                );
            });
        });

        it('logError 在 httpLogger 缺失时直接返回', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            (client as any).httpLogger = undefined;

            assert.doesNotThrow(() => {
                (client as any).logError(
                    { method: 'GET', url: 'https://example.com' },
                    new Error('fail'),
                    5
                );
            });
        });

        it('logStreamCompleted 记录 N/A 吞吐量分支', () => {
            const debugSpy = sandbox.spy();
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: (...args: any[]) => debugSpy(...args),
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                }
            });
            // 避免 logResponse 真实记录
            (client as any).httpLogger = undefined;

            (client as any).logStreamCompleted(
                { method: 'GET', url: 'https://example.com' },
                { status: 200, statusText: 'OK', headers: {}, data: '', config: { method: 'GET', url: 'https://example.com' } },
                20,
                20,
                0
            );

            assert.equal(debugSpy.called, true);
            const meta = debugSpy.lastCall.args[1];
            assert.equal(meta.throughput, 'N/A');
        });

        it('logStreamCompleted 吞吐量分支应输出数值', () => {
            const debugSpy = sandbox.spy();
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: (...args: any[]) => debugSpy(...args),
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                }
            });
            (client as any).httpLogger = undefined;

            (client as any).logStreamCompleted(
                { method: 'GET', url: 'https://example.com' },
                { status: 200, statusText: 'OK', headers: {}, data: '', config: { method: 'GET', url: 'https://example.com' } },
                10,
                30,
                1024
            );

            const meta = debugSpy.lastCall.args[1];
            assert.notEqual(meta.throughput, 'N/A');
        });

        it('logError 应调用 httpLogger.logFailed', () => {
            const logFailed = sandbox.spy();
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    httpLogger: {
                        logSuccess: sandbox.spy(),
                        logFailed
                    } as any,
                    logger: {
                        debug: () => {},
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                },
                request: { retries: 2 }
            });

            const httpError = new HttpError(
                'oops',
                'CODE',
                500,
                {
                    status: 500,
                    statusText: 'ERR',
                    headers: {},
                    data: 'x',
                    config: { method: 'GET', url: 'https://example.com' }
                }
            );

            (client as any).logError({ method: 'GET', url: 'https://example.com' }, httpError, 20);

            assert.equal(logFailed.calledOnce, true);
            const payload = logFailed.firstCall.args[0];
            assert.equal(payload.errorCode, 'CODE');
            assert.equal(payload.status, 500);
        });

        it('logError 非 Error 输入应包装为 UNKNOWN_ERROR', () => {
            const logFailed = sandbox.spy();
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    httpLogger: {
                        logSuccess: sandbox.spy(),
                        logFailed
                    } as any,
                    logger: {
                        debug: () => {},
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                },
                request: { retries: 1 }
            });

            (client as any).logError({ method: 'GET', url: 'https://example.com' }, 'boom', 10);

            const payload = logFailed.firstCall.args[0];
            assert.equal(payload.errorCode, 'UNKNOWN_ERROR');
            assert.equal(payload.error.message, 'boom');
        });
    });

    describe('流式响应覆盖', () => {
        it('wrapStreamResponse 应统计字节并触发完成日志', async () => {
            const debugLogs: any[] = [];
            const client = new NsHttpClient({
                adapter: EClientAdapter.axios,
                logging: {
                    enabled: true,
                    logger: {
                        debug: (...args) => debugLogs.push({ level: 'debug', args }),
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                },
                security: {
                    enableDnsValidation: false,
                    enableIpValidation: false,
                    allowPrivateIp: true
                }
            });

            const stream = new PassThrough();
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                // 异步写入模拟流数据
                setTimeout(() => {
                    stream.write(Buffer.from('hello'));
                    stream.end();
                }, 0);

                return {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: stream,
                    config: options
                };
            });

            const res = await client.request({
                method: 'GET',
                url: 'https://example.com/stream'
            });

            // 读取包装后的流，确保 end 触发
            await new Promise<void>((resolve, reject) => {
                let received = '';
                res.data.on('data', (chunk: Buffer) => {
                    received += chunk.toString();
                });
                res.data.on('end', () => {
                    assert.equal(received, 'hello');
                    resolve();
                });
                res.data.on('error', reject);
            });

            assert.ok(debugLogs.length > 0);
        });

        it('wrapStreamResponse 直接调用应触发 data/end 分支', async () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            const originalStream = new PassThrough();

            const wrapped = (client as any).wrapStreamResponse(
                { method: 'GET', url: 'https://example.com/stream' },
                {
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    data: originalStream,
                    config: { method: 'GET', url: 'https://example.com/stream' }
                },
                Date.now(),
                5
            );

            // 模拟写入与结束
            originalStream.write(Buffer.from('data'));
            originalStream.end();

            await new Promise<void>((resolve, reject) => {
                let buf = '';
                wrapped.data.on('data', (chunk: Buffer) => {
                    buf += chunk.toString();
                });
                wrapped.data.on('end', () => {
                    assert.ok(buf.includes('data'));
                    resolve();
                });
                wrapped.data.on('error', reject);
            });
        });
    });

    describe('forward proxy 分支覆盖', () => {
        it('applyForwardProxy 命中 no_proxy 时应返回', () => {
            const debugSpy = sandbox.spy();
            const client = new NsHttpClient({
                logging: {
                    enabled: true,
                    logger: {
                        debug: (...args: any[]) => debugSpy(...args),
                        info: () => {},
                        warn: () => {},
                        error: () => {}
                    }
                }
            });
            (client as any).forwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['skip.com']
            };

            const options: any = { method: 'GET', url: 'http://skip.com' };
            (client as any).applyForwardProxy(options);

            assert.equal(options.meta, undefined);
            assert.equal(debugSpy.called, true);
        });

        it('applyForwardProxy http 分支应附加正向代理', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            (client as any).forwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: []
            };

            const options: any = { method: 'GET', url: 'http://example.com' };
            (client as any).applyForwardProxy(options);

            assert.equal(options.meta.__forwardProxy.proxyUrl, 'http://proxy.example.com:8080');
            assert.equal(options.meta.__forwardProxy.isHttps, false);
        });

        it('applyForwardProxy https 分支应附加正向代理', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            (client as any).forwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: []
            };

            const options: any = { method: 'GET', url: 'https://secure.example.com' };
            (client as any).applyForwardProxy(options);

            assert.equal(options.meta.__forwardProxy.proxyUrl, 'https://proxy.example.com:8443');
            assert.equal(options.meta.__forwardProxy.isHttps, true);
        });

        it('applyForwardProxy no_proxy 未匹配时应继续附加代理', () => {
            const client = new NsHttpClient({ logging: { enabled: false } });
            (client as any).forwardProxy = {
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['other.com']
            };

            const options: any = { method: 'GET', url: 'https://example.com' };
            (client as any).applyForwardProxy(options);

            assert.equal(options.meta.__forwardProxy.proxyUrl, 'https://proxy.example.com:8443');
            assert.equal(options.meta.__forwardProxy.isHttps, true);
        });
    });

    describe('重定向', () => {
        const redirectResponse = (status: number, location?: string): HttpResponse => {
            return {
                status,
                statusText: 'Redirect',
                headers: location ? { location } : {},
                data: '',
                config: { method: 'GET', url: '' }
            };
        };

        const okResponse = (): HttpResponse => {
            return {
                status: 200,
                statusText: 'OK',
                headers: {},
                data: { ok: true },
                config: { method: 'GET', url: '' }
            };
        };

        const headerValue = (
            headers: HttpRequestOptions['headers'],
            name: string
        ): string | number | undefined => {
            if (!headers) {
                return undefined;
            }
            const key = Object.keys(headers).find(item => item.toLowerCase() === name);
            return key ? headers[key] : undefined;
        };

        const stubResponses = (responses: HttpResponse[], adapter = EClientAdapter.axios): HttpRequestOptions[] => {
            const calls: HttpRequestOptions[] = [];
            const prototype = adapter === EClientAdapter.undici
                ? UndiciAdapter.prototype
                : AxiosAdapter.prototype;
            sandbox.stub(prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                calls.push({
                    ...options,
                    headers: options.headers ? { ...options.headers } : undefined,
                    meta: options.meta ? { ...options.meta } : undefined
                });
                const response = responses[calls.length - 1];
                if (!response) {
                    throw new Error(`unexpected request ${ options.url }`);
                }
                return response;
            });
            return calls;
        };

        it('304 应该原样返回，不跟跳', async () => {
            const calls = stubResponses([
                redirectResponse(304)
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });

            const response = await client.request({
                method: 'GET',
                url: 'https://example.com/cached'
            });

            assert.equal(response.status, 304);
            assert.equal(calls.length, 1);
        });

        it('应该跟到最终响应，并解析相对 Location', async () => {
            const calls = stubResponses([
                redirectResponse(302, '/next'),
                okResponse()
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });

            const response = await client.request({
                method: 'GET',
                url: 'https://example.com/start',
                params: { q: '1' }
            });

            assert.equal(response.status, 200);
            assert.deepEqual(response.data, { ok: true });
            assert.equal(calls.length, 2);
            assert.equal(calls[1].url, 'https://example.com/next');
            assert.equal(calls[1].params, undefined);
        });

        it('次数用尽时应该抛出 max redirects', async () => {
            const calls = stubResponses([
                redirectResponse(302, 'https://example.com/hop-1'),
                redirectResponse(302, 'https://example.com/hop-2')
            ]);
            const client = new NsHttpClient({
                logging: { enabled: false },
                request: { maxRedirects: 1 }
            });

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://example.com/start'
            }), (error: any) => {
                assert.ok(error instanceof Error);
                assert.equal(error.message, 'max redirects');
                assert.equal(calls.length, 2);
                assert.equal(calls[1].url, 'https://example.com/hop-1');
                return true;
            });
        });

        it('跟跳应该把剩余超时传给下一跳', async () => {
            let now = 1_000;
            sandbox.stub(Date, 'now').callsFake(() => now);
            const calls: HttpRequestOptions[] = [];
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                calls.push(options);
                if (calls.length === 1) {
                    now += 200;
                    return redirectResponse(302, 'https://example.com/next');
                }
                return okResponse();
            });
            const client = new NsHttpClient({ logging: { enabled: false } });

            await client.request({
                method: 'GET',
                url: 'https://example.com/start',
                timeout: 300
            });

            assert.equal(calls.length, 2);
            assert.equal(calls[1].timeout, 100);
        });

        it('配置里的超时也应该在跟跳时扣减', async () => {
            let now = 1_000;
            sandbox.stub(Date, 'now').callsFake(() => now);
            const calls: HttpRequestOptions[] = [];
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                calls.push(options);
                if (calls.length === 1) {
                    now += 80;
                    return redirectResponse(302, 'https://example.com/next');
                }
                return okResponse();
            });
            const client = new NsHttpClient({
                logging: { enabled: false },
                request: { timeout: 300 }
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com/start'
            });

            assert.equal(calls[1].timeout, 220);
        });

        it('剩余超时用尽时应该停止跟跳', async () => {
            let now = 1_000;
            sandbox.stub(Date, 'now').callsFake(() => now);
            const calls: HttpRequestOptions[] = [];
            sandbox.stub(AxiosAdapter.prototype, 'request').callsFake(async (options: HttpRequestOptions) => {
                calls.push(options);
                now += 300;
                return redirectResponse(302, 'https://example.com/next');
            });
            const client = new NsHttpClient({ logging: { enabled: false } });

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://example.com/start',
                timeout: 300
            }), (error: any) => {
                assert.ok(error instanceof HttpError);
                assert.equal(error.code, 'ECONNABORTED');
                assert.equal(error.message, 'timeout of 300ms exceeded');
                assert.equal(error.request?.url, 'https://example.com/next');
                assert.equal(calls.length, 1);
                return true;
            });
        });

        it('没有 Location 时应该返回 3xx', async () => {
            const calls = stubResponses([
                redirectResponse(302)
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });

            const response = await client.request({
                method: 'GET',
                url: 'https://example.com/start'
            });

            assert.equal(response.status, 302);
            assert.equal(calls.length, 1);
        });

        it('axios 跨源 302 应该把 POST 改成 GET 并去掉内容', async () => {
            const calls = stubResponses([
                redirectResponse(302, 'https://other.example/next'),
                okResponse()
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });

            await client.request({
                method: 'POST',
                url: 'https://example.com/start',
                headers: {
                    Host: 'example.com',
                    Authorization: 'Bearer secret',
                    Cookie: 'a=b',
                    'Proxy-Authorization': 'Basic eA==',
                    'Content-Type': 'application/json'
                },
                body: '{"a":1}'
            });

            assert.equal(headerValue(calls[1].headers, 'host'), undefined);
            assert.equal(headerValue(calls[1].headers, 'authorization'), undefined);
            assert.equal(headerValue(calls[1].headers, 'cookie'), undefined);
            assert.equal(headerValue(calls[1].headers, 'proxy-authorization'), undefined);
            assert.equal(headerValue(calls[1].headers, 'content-type'), undefined);
            assert.equal(calls[1].method, 'GET');
            assert.equal(calls[1].body, undefined);
        });

        it('undici 跨源 302 应该保留 POST 和 body，并去掉敏感头', async () => {
            const calls = stubResponses([
                redirectResponse(302, 'https://other.example/next'),
                okResponse()
            ], EClientAdapter.undici);
            const client = new NsHttpClient({
                adapter: EClientAdapter.undici,
                logging: { enabled: false }
            });

            await client.request({
                method: 'POST',
                url: 'https://example.com/start',
                headers: {
                    Host: 'example.com',
                    Authorization: 'Bearer secret',
                    Cookie: 'a=b',
                    'Proxy-Authorization': 'Basic eA==',
                    'Content-Type': 'application/json'
                },
                body: '{"a":1}'
            });

            assert.equal(headerValue(calls[1].headers, 'host'), undefined);
            assert.equal(headerValue(calls[1].headers, 'authorization'), undefined);
            assert.equal(headerValue(calls[1].headers, 'cookie'), undefined);
            assert.equal(headerValue(calls[1].headers, 'proxy-authorization'), undefined);
            assert.equal(headerValue(calls[1].headers, 'content-type'), 'application/json');
            assert.equal(calls[1].method, 'POST');
            assert.equal(calls[1].body, '{"a":1}');
        });

        it('同源 302 应该保留 authorization', async () => {
            const calls = stubResponses([
                redirectResponse(302, 'https://example.com/next'),
                okResponse()
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });

            await client.request({
                method: 'GET',
                url: 'https://example.com/start',
                headers: {
                    Host: 'example.com',
                    Authorization: 'Bearer secret'
                }
            });

            assert.equal(headerValue(calls[1].headers, 'host'), undefined);
            assert.equal(headerValue(calls[1].headers, 'authorization'), 'Bearer secret');
        });

        it('303 应该改成 GET 并去掉 content 头和 body', async () => {
            const calls = stubResponses([
                redirectResponse(303, 'https://example.com/done'),
                okResponse()
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });

            await client.request({
                method: 'POST',
                url: 'https://example.com/start',
                headers: {
                    Authorization: 'Bearer secret',
                    'Content-Type': 'application/json',
                    'Content-Length': '7'
                },
                body: '{"a":1}'
            });

            assert.equal(calls[1].method, 'GET');
            assert.equal(calls[1].body, undefined);
            assert.equal(headerValue(calls[1].headers, 'content-type'), undefined);
            assert.equal(headerValue(calls[1].headers, 'content-length'), undefined);
            assert.equal(headerValue(calls[1].headers, 'authorization'), 'Bearer secret');
        });

        it('下一跳的私网地址应该被拒绝', async () => {
            const calls = stubResponses([
                redirectResponse(302, 'http://127.0.0.1/secret')
            ]);
            const client = new NsHttpClient({
                logging: { enabled: false },
                security: {
                    enableIpValidation: true,
                    enableDnsValidation: false,
                    allowPrivateIp: false
                }
            });

            await assert.rejects(client.request({
                method: 'GET',
                url: 'https://example.com/start'
            }), (error: any) => {
                assert.ok(error instanceof SecurityError);
                assert.equal(error.code, 'SSRF_VALIDATION_FAILED');
                assert.equal(error.url, 'http://127.0.0.1/secret');
                assert.equal(calls.length, 1);
                return true;
            });
        });

        it('下一跳应该按新地址重新决定是否走代理', async () => {
            const calls = stubResponses([
                redirectResponse(302, 'https://internal.local/next'),
                okResponse()
            ]);
            const client = new NsHttpClient({ logging: { enabled: false } });
            client.withForwardProxy({
                enabled: true,
                http_proxy: 'http://proxy.example.com:8080',
                https_proxy: 'https://proxy.example.com:8443',
                no_proxy: ['internal.local']
            });

            await client.request({
                method: 'GET',
                url: 'https://example.com/start',
                meta: { scene: 'redirect' }
            });

            assert.equal(calls[0].meta?.__forwardProxy.proxyUrl, 'https://proxy.example.com:8443');
            assert.equal(calls[1].meta?.__forwardProxy, undefined);
            assert.equal(calls[1].meta?.scene, 'redirect');
        });
    });
});

describe('重定向请求体', () => {
    const listen = async (status = 307): Promise<{
        server: Server,
        url: string,
        finalBodies: string[],
        finalMethods: string[]
    }> => {
        const finalBodies: string[] = [];
        const finalMethods: string[] = [];
        const server = createServer((req, res) => {
            const chunks: Buffer[] = [];
            req.on('data', (chunk: Buffer) => {
                chunks.push(chunk);
            });
            req.on('end', () => {
                const body = Buffer.concat(chunks).toString();
                if (req.url === '/upload') {
                    res.writeHead(status, { location: '/final' });
                    res.end();
                    return;
                }
                finalBodies.push(body);
                finalMethods.push(req.method ?? '');
                res.writeHead(200, { 'content-type': 'text/plain' });
                res.end('ok');
            });
        });
        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });
        const { port } = server.address() as AddressInfo;
        return {
            server,
            url: `http://127.0.0.1:${ port }/upload`,
            finalBodies,
            finalMethods
        };
    };

    const close = (server: Server): Promise<void> => {
        return new Promise((resolve) => {
            server.close(() => resolve());
        });
    };

    for (const adapter of [EClientAdapter.axios, EClientAdapter.undici]) {
        it(`${ adapter } 流式上传遇到 307 时应该拒绝跟跳`, async () => {
            const running = await listen();
            const client = new NsHttpClient({
                adapter,
                logging: { enabled: false }
            });

            try {
                await assert.rejects(client.request({
                    method: 'PUT',
                    url: running.url,
                    body: Readable.from(['upload-content'])
                }), (error: any) => {
                    assert.equal(error.message, 'Request body is not replayable');
                    assert.deepEqual(running.finalBodies, []);
                    return true;
                });
            } finally {
                await close(running.server);
            }
        });

        it(`${ adapter } 可重放的请求体应该原样发到下一跳`, async () => {
            const running = await listen();
            const client = new NsHttpClient({
                adapter,
                logging: { enabled: false }
            });

            try {
                const response = await client.request({
                    method: 'PUT',
                    url: running.url,
                    body: 'upload-content'
                });
                assert.equal(response.status, 200);
                assert.deepEqual(running.finalBodies, ['upload-content']);
            } finally {
                await close(running.server);
            }
        });
    }

    it('axios 的 POST 302 应该改成 GET 且不带请求体', async () => {
        const running = await listen(302);
        const client = new NsHttpClient({
            adapter: EClientAdapter.axios,
            logging: { enabled: false }
        });

        try {
            const response = await client.request({
                method: 'POST',
                url: running.url,
                headers: { 'Content-Type': 'text/plain' },
                body: 'write-once'
            });
            assert.equal(response.status, 200);
            assert.deepEqual(running.finalMethods, ['GET']);
            assert.deepEqual(running.finalBodies, ['']);
        } finally {
            await close(running.server);
        }
    });

    it('undici 的 POST 302 应该保留方法和请求体', async () => {
        const running = await listen(302);
        const client = new NsHttpClient({
            adapter: EClientAdapter.undici,
            logging: { enabled: false }
        });

        try {
            const response = await client.request({
                method: 'POST',
                url: running.url,
                headers: { 'Content-Type': 'text/plain' },
                body: 'write-once'
            });
            assert.equal(response.status, 200);
            assert.deepEqual(running.finalMethods, ['POST']);
            assert.deepEqual(running.finalBodies, ['write-once']);
        } finally {
            await close(running.server);
        }
    });
});
