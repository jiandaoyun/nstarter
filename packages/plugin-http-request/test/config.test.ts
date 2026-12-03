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

        it('config: enforce numeric request limits', () => {
            const limits = [
                ['timeout', [0, -1], /timeout/i],
                ['retries', [-1], /retries/i],
                ['retryDelay', [-1], /retry delay/i],
                ['maxRedirects', [-1], /max redirects/i],
                ['maxRequestBodySize', [0, -2], /max request body size/i],
                ['maxResponseBodySize', [0, -2], /max response body size/i]
            ] as const;
            for (const [key, invalidValues, message] of limits) {
                for (const value of invalidValues) {
                    const config = mergeConfig();
                    config.request[key] = value;
                    assert.throws(() => validateConfig(config), message, `${ key }=${ value }`);
                }
            }
        });

        it('config: accept DNS cache TTL from zero through five minutes', () => {
            const maxTtl = 5 * 60 * 1000;
            const config = mergeConfig();
            for (const ttl of [0, maxTtl]) {
                config.security.dnsCacheTtl = ttl;
                assert.doesNotThrow(() => validateConfig(config));
            }
            for (const ttl of [-1, maxTtl + 1]) {
                config.security.dnsCacheTtl = ttl;
                assert.throws(() => validateConfig(config), /dns cache ttl/i);
            }
        });

        it('应该拒绝非正数日志体最大长度', () => {
            const config = mergeConfig({ logging: { bodyMaxLength: 0 } as any });
            assert.throws(() => validateConfig(config), /body max length/i);
        });
    });
});
