/**
 * 日志过滤器测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LogFilter } from 'nstarter-http-request';
import type {
    IResSuccessOptions,
    IResFailedOptions
} from 'nstarter-http-request';

describe('LogFilter', () => {
    // 辅助函数：创建成功的请求选项
    const createSuccessOptions = (overrides?: Partial<IResSuccessOptions>): IResSuccessOptions => ({
        isSuccess: true,
        timestamp: Date.now(),
        request: {
            method: 'GET',
            url: 'https://example.com/api/users',
            scenario: 'test'
        },
        response: {
            status: 200,
            statusText: 'OK',
            headers: {},
            data: {},
            config: {} as any
        },
        duration: 100,
        retryCount: 0,
        ...overrides
    });

    // 辅助函数：创建失败的请求选项
    const createFailedOptions = (overrides?: Partial<IResFailedOptions>): IResFailedOptions => ({
        isSuccess: false,
        timestamp: Date.now(),
        request: {
            method: 'POST',
            url: 'https://example.com/api/orders',
            scenario: 'test'
        },
        error: new Error('Request failed'),
        errorCode: 'NETWORK_ERROR',
        status: 500,
        duration: 200,
        retryCount: 2,
        ...overrides
    });

    describe('Basic filtering', () => {
        it('应该在未配置过滤器时通过所有请求', () => {
            const filter = new LogFilter();

            assert.equal(filter.shouldLog(createSuccessOptions()), true);
            assert.equal(filter.shouldLog(createFailedOptions()), true);
        });

        it('应该只在 onlyFailed 为 true 时记录失败的请求', () => {
            const filter = new LogFilter({ onlyFailed: true });

            assert.equal(filter.shouldLog(createSuccessOptions()), false);
            assert.equal(filter.shouldLog(createFailedOptions()), true);
        });

        it('应该只在 onlySuccess 为 true 时记录成功的请求', () => {
            const filter = new LogFilter({ onlySuccess: true });

            assert.equal(filter.shouldLog(createSuccessOptions()), true);
            assert.equal(filter.shouldLog(createFailedOptions()), false);
        });
    });

    describe('HTTP method filtering', () => {
        it('应该按 HTTP 方法过滤', () => {
            const filter = new LogFilter({ methods: ['POST', 'PUT'] });

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'test' }
            })), false);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'POST', url: 'test' }
            })), true);

            assert.equal(filter.shouldLog(createFailedOptions({
                request: { method: 'PUT', url: 'test' }
            })), true);
        });
    });

    describe('URL pattern filtering', () => {
        it('应该按字符串 URL 模式过滤', () => {
            const filter = new LogFilter({ urlPatterns: ['/api/', 'payment'] });

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/api/users' }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/payment' }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/about' }
            })), false);
        });

        it('应该按正则表达式 URL 模式过滤', () => {
            const filter = new LogFilter({
                urlPatterns: [/\/api\/users\/\d+/, /\/orders\/[a-z0-9]+/i]
            });

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/api/users/123' }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/orders/abc123' }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/api/products' }
            })), false);
        });
    });

    describe('Scenario filtering', () => {
        it('应该按场景过滤', () => {
            const filter = new LogFilter({ scenarios: ['user-login', 'payment'] });

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'test', scenario: 'user-login' }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'test', scenario: 'payment' }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'test', scenario: 'data-fetch' }
            })), false);
        });

        it('应该在设置场景过滤器时拒绝没有场景的请求', () => {
            const filter = new LogFilter({ scenarios: ['user-login'] });

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'test', scenario: undefined }
            })), false);
        });
    });

    describe('Status code filtering', () => {
        it('应该按特定状态码过滤', () => {
            const filter = new LogFilter({ statusCodes: [401, 403, 404, 500] });

            assert.equal(filter.shouldLog(createSuccessOptions({
                response: { status: 200, statusText: 'OK', headers: {}, data: {}, config: {} as any }
            })), false);

            assert.equal(filter.shouldLog(createSuccessOptions({
                response: { status: 404, statusText: 'Not Found', headers: {}, data: {}, config: {} as any }
            })), true);

            assert.equal(filter.shouldLog(createFailedOptions({ status: 500 })), true);
            assert.equal(filter.shouldLog(createFailedOptions({ status: 200 })), false);
        });

        it('应该按状态码范围过滤', () => {
            const filter = new LogFilter({
                statusCodeRanges: [
                    { min: 400, max: 499 },
                    { min: 500, max: 599 }
                ]
            });

            assert.equal(filter.shouldLog(createSuccessOptions({
                response: { status: 200, statusText: 'OK', headers: {}, data: {}, config: {} as any }
            })), false);

            assert.equal(filter.shouldLog(createSuccessOptions({
                response: { status: 404, statusText: 'Not Found', headers: {}, data: {}, config: {} as any }
            })), true);

            assert.equal(filter.shouldLog(createFailedOptions({ status: 500 })), true);
            assert.equal(filter.shouldLog(createFailedOptions({ status: 302 })), false);
        });

        it('状态码缺失时应直接通过', () => {
            const filter = new LogFilter({ statusCodes: [500] });

            assert.equal(filter.shouldLog(createFailedOptions({ status: undefined })), true);
        });
    });

    describe('Duration filtering', () => {
        it('应该按最小持续时间过滤', () => {
            const filter = new LogFilter({ minDuration: 1000 });

            assert.equal(filter.shouldLog(createSuccessOptions({ duration: 500 })), false);
            assert.equal(filter.shouldLog(createSuccessOptions({ duration: 1000 })), true);
            assert.equal(filter.shouldLog(createSuccessOptions({ duration: 1500 })), true);
            assert.equal(filter.shouldLog(createFailedOptions({ duration: 2000 })), true);
        });

        it('未提供 duration 时应默认通过', () => {
            const filter = new LogFilter({ minDuration: 1000 });
            assert.equal(filter.shouldLog(createSuccessOptions({ duration: undefined })), true);
            assert.equal(filter.shouldLog(createFailedOptions({ duration: undefined })), true);
        });
    });

    describe('Custom filter', () => {
        it('应该使用自定义过滤函数', () => {
            const filter = new LogFilter({
                customFilter: (options) => {
                    // 只记录管理员用户的请求
                    return options.request.meta?.userId === 'admin';
                }
            });

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: {
                    method: 'GET',
                    url: 'test',
                    meta: { userId: 'admin' }
                }
            })), true);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: {
                    method: 'GET',
                    url: 'test',
                    meta: { userId: 'user123' }
                }
            })), false);

            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'test' }
            })), false);
        });
    });

    describe('Config update', () => {
        it('updateConfig 应合并新配置', () => {
            const filter = new LogFilter({ methods: ['GET'] });
            filter.updateConfig({ onlyFailed: true, methods: ['POST'] });
            const opts = createFailedOptions({ request: { method: 'POST', url: 'https://example.com' } });

            assert.equal(filter.shouldLog(opts), true);
            // 成功请求应被 onlyFailed 拦截
            assert.equal(filter.shouldLog(createSuccessOptions({ request: { method: 'POST', url: 'https://example.com' } })), false);
        });

        it('getConfig 应返回浅拷贝', () => {
            const filter = new LogFilter({ methods: ['GET'] });
            const cfg = filter.getConfig();
            // 返回对象不是同一个引用
            assert.notEqual(cfg, filter.getConfig());
            // 基本字段保持一致
            assert.deepEqual(cfg.methods, ['GET']);
        });
    });

    describe('Combined filters', () => {
        it('应该应用所有过滤器（AND 逻辑）', () => {
            const filter = new LogFilter({
                methods: ['POST', 'PUT'],
                urlPatterns: ['/api/'],
                statusCodeRanges: [{ min: 400, max: 599 }],
                minDuration: 500
            });

            // 满足所有条件
            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'POST', url: 'https://example.com/api/users' },
                response: { status: 500, statusText: 'Error', headers: {}, data: {}, config: {} as any },
                duration: 600
            })), true);

            // 不满足 method
            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'GET', url: 'https://example.com/api/users' },
                response: { status: 500, statusText: 'Error', headers: {}, data: {}, config: {} as any },
                duration: 600
            })), false);

            // 不满足 URL pattern
            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'POST', url: 'https://example.com/about' },
                response: { status: 500, statusText: 'Error', headers: {}, data: {}, config: {} as any },
                duration: 600
            })), false);

            // 不满足 status code
            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'POST', url: 'https://example.com/api/users' },
                response: { status: 200, statusText: 'OK', headers: {}, data: {}, config: {} as any },
                duration: 600
            })), false);

            // 不满足 duration
            assert.equal(filter.shouldLog(createSuccessOptions({
                request: { method: 'POST', url: 'https://example.com/api/users' },
                response: { status: 500, statusText: 'Error', headers: {}, data: {}, config: {} as any },
                duration: 300
            })), false);
        });
    });

    describe('Config management', () => {
        it('应该允许更新配置', () => {
            const filter = new LogFilter({ onlyFailed: true });

            assert.equal(filter.shouldLog(createSuccessOptions()), false);

            filter.updateConfig({ onlyFailed: false, onlySuccess: true });

            assert.equal(filter.shouldLog(createSuccessOptions()), true);
            assert.equal(filter.shouldLog(createFailedOptions()), false);
        });

        it('应该允许获取当前配置', () => {
            const config = {
                onlyFailed: true,
                methods: ['POST'],
                minDuration: 1000
            };
            const filter = new LogFilter(config);

            const currentConfig = filter.getConfig();
            assert.equal(currentConfig.onlyFailed, true);
            assert.deepEqual(currentConfig.methods, ['POST']);
            assert.equal(currentConfig.minDuration, 1000);
        });
    });
});

