/**
 * 配置管理测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    EClientAdapter,
    mergeConfig,
    validateConfig
} from 'nstarter-http-request';


describe('Config', () => {
    describe('mergeConfig', () => {
        it('应该在未提供用户配置时使用默认配置', () => {
            const config = mergeConfig();
            assert.equal(config.adapter, 'axios');
            assert.equal(config.security.enableDnsValidation, false);
            assert.equal(config.security.enableIpValidation, false);
            assert.equal(config.security.allowPrivateIp, false);
            assert.equal(config.security.rejectUnauthorized, true);
            assert.equal(config.request.timeout, undefined);
            assert.equal(config.request.maxRequestBodySize, 10 * 1024 * 1024);
            assert.equal(config.request.maxResponseBodySize, 50 * 1024 * 1024);
        });

        it('应该将用户配置与默认配置合并', () => {
            const config = mergeConfig({
                adapter: EClientAdapter.undici,
                security: {
                    allowPrivateIp: true
                }
            });

            assert.equal(config.adapter, EClientAdapter.undici);
            assert.equal(config.security.allowPrivateIp, true);
            assert.equal(config.security.enableDnsValidation, false); // default
        });

        it('应该保留嵌套配置', () => {
            const config = mergeConfig({
                security: {
                    whitelist: ['example.com'],
                    blacklist: ['bad.com']
                }
            });

            assert.deepEqual(config.security.whitelist, ['example.com']);
            assert.deepEqual(config.security.blacklist, ['bad.com']);
        });

        it('应该允许自定义安全配置', () => {
            const config = mergeConfig({
                security: {
                    rejectUnauthorized: false
                }
            });

            assert.equal(config.security.rejectUnauthorized, false);
        });

        it('应该忽略用户配置中的 null 和 undefined 并保留默认值', () => {
            const config = mergeConfig({
                security: {
                    rejectUnauthorized: null
                },
                logging: {
                    bodyMaxLength: undefined
                },
                request: {
                    maxRedirects: null,
                    maxResponseBodySize: undefined
                }
            } as any);

            assert.equal(config.security.rejectUnauthorized, true);
            assert.equal(config.logging.bodyMaxLength, 1024 * 1024);
            assert.equal(config.request.maxRedirects, 5);
            assert.equal(config.request.maxResponseBodySize, 50 * 1024 * 1024);
        });

        it('应该在用户配置为 null 时使用默认配置', () => {
            const config = mergeConfig(null as any);

            assert.equal(config.adapter, 'axios');
            assert.equal(config.request.maxResponseBodySize, 50 * 1024 * 1024);
        });
    });

    describe('validateConfig', () => {
        it('应该接受有效配置', () => {
            const config = mergeConfig();
            assert.doesNotThrow(() => validateConfig(config));
        });

        it('应该拒绝无效的适配器', () => {
            const config = mergeConfig({ adapter: 'invalid' as any });
            assert.throws(() => validateConfig(config), /invalid adapter/i);
        });

        it('应该拒绝负数超时', () => {
            const config = mergeConfig({ request: { timeout: -1 } as any });
            assert.throws(() => validateConfig(config), /timeout/i);
        });

        it('应该拒绝 0 超时', () => {
            const config = mergeConfig({ request: { timeout: 0 } });

            assert.equal(config.request.timeout, 0);
            assert.throws(() => validateConfig(config), /timeout/i);
        });

        it('应该拒绝负数重试次数', () => {
            const config = mergeConfig({ request: { retries: -1 } as any });
            assert.throws(() => validateConfig(config), /retries/i);
        });

        it('应该拒绝负数 DNS 缓存 TTL', () => {
            const config = mergeConfig({ security: { dnsCacheTtl: -1 } });
            assert.throws(() => validateConfig(config), /dns cache ttl/i);
        });

        it('应该拒绝超过最大值的 DNS 缓存 TTL（24 小时）', () => {
            const maxTtl = 24 * 60 * 60 * 1000; // 24 hours
            const config = mergeConfig({ security: { dnsCacheTtl: maxTtl + 1 } });
            assert.throws(() => validateConfig(config), /dns cache ttl.*exceed.*24 hours/i);
        });

        it('应该接受最大值的 DNS 缓存 TTL（5 分钟）', () => {
            const maxTtl = 5 * 60 * 1000; // 5 minutes
            const config = mergeConfig({ security: { dnsCacheTtl: maxTtl } });
            assert.doesNotThrow(() => validateConfig(config));
        });

        it('应该拒绝负数重试延迟', () => {
            const config = mergeConfig({ request: { retryDelay: -1 } as any });
            assert.throws(() => validateConfig(config), /retry delay/i);
        });

        it('应该拒绝负数最大重定向次数', () => {
            const config = mergeConfig({ request: { maxRedirects: -1 } as any });
            assert.throws(() => validateConfig(config), /max redirects/i);
        });

        for (const size of [0, -2, -10]) {
            it(`应该拒绝最大请求体大小 ${ size }`, () => {
                const config = mergeConfig({ request: { maxRequestBodySize: size } });
                assert.throws(() => validateConfig(config), /max request body size/i);
            });

            it(`应该拒绝最大响应体大小 ${ size }`, () => {
                const config = mergeConfig({ request: { maxResponseBodySize: size } });
                assert.throws(() => validateConfig(config), /max response body size/i);
            });
        }

        it('应该拒绝非正数日志体最大长度', () => {
            const config = mergeConfig({ logging: { bodyMaxLength: 0 } as any });
            assert.throws(() => validateConfig(config), /body max length/i);
        });
    });
});
