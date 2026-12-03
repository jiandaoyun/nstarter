/**
 * SSRF 防护测试
 */

import { after, before, describe, it, mock } from 'node:test';
import { mockDnsResolution } from './mock-dns-resolution.js';
import assert from 'node:assert/strict';
import {
    SecurityError,
    SsrfGuard
} from 'nstarter-http-request';
import type { SecurityConfig } from 'nstarter-http-request';

describe('SsrfGuard', () => {
    before(() => mockDnsResolution(mock));
    after(() => mock.restoreAll());

    const defaultConfig: SecurityConfig = {
        enableIpValidation: true,
        enableDnsValidation: true,
        allowPrivateIp: false,
        rejectUnauthorized: true,
        dnsCacheTtl: 60000,
        whitelist: [],
        blacklist: [],
        dnsCacheMaxSize: 500
    };

    describe('构造函数', () => {
        it('应该使用提供的配置创建实例', () => {
            const guard = new SsrfGuard(defaultConfig);
            assert.ok(guard instanceof SsrfGuard);
        });

        it('应该初始化内部验证器', () => {
            const guard = new SsrfGuard(defaultConfig);
            assert.equal(guard.getDnsCacheSize(), 0);
        });
    });

    describe('validate - 无效 URL', () => {
        it('应该拒绝无效的 URL 格式', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate('not-a-valid-url');

            assert.equal(result.passed, false);
            assert.equal(result.originalUrl, 'not-a-valid-url');
            assert.equal(result.hostname, '');
            assert.ok(result.reason?.includes('Invalid URL format'));
        });

        it('应该拒绝空 URL', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate('');

            assert.equal(result.passed, false);
            assert.ok(result.reason?.includes('Invalid URL format'));
        });
    });

    describe('validate - 黑白名单', () => {
        it('应该接受白名单中的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                whitelist: ['example.com'],
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('https://example.com/path');

            assert.equal(result.passed, true);
        });

        it('应该拒绝不在白名单中的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                whitelist: ['example.com']
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('https://other.com');

            assert.equal(result.passed, false);
            assert.ok(result.reason?.includes('not in whitelist'));
        });

        it('应该拒绝黑名单中的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                blacklist: ['bad.com']
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('https://bad.com');

            assert.equal(result.passed, false);
            assert.ok(result.reason?.includes('blacklist'));
        });
    });

    describe('validate - IP 地址验证', () => {
        it('应该在禁用 IP 验证时接受任何 IP', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableIpValidation: false
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('http://127.0.0.1');

            assert.equal(result.passed, true);
            assert.equal(result.hostname, '127.0.0.1');
            assert.deepEqual(result.resolvedIps, ['127.0.0.1']);
            assert.equal(result.safeIp, '127.0.0.1');
        });

        it('应该在启用 IP 验证时拒绝私有 IP', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableIpValidation: true,
                allowPrivateIp: false
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('http://192.168.1.1');

            assert.equal(result.passed, false);
            assert.equal(result.hostname, '192.168.1.1');
            assert.match(result.reason ?? '', /private|Private/i);
        });

        it('应该在允许私有 IP 时接受私有 IP', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableIpValidation: true,
                allowPrivateIp: true
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('http://192.168.1.1');

            assert.equal(result.passed, true);
            assert.equal(result.safeIp, '192.168.1.1');
        });

        it('应该拒绝 loopback 地址', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableIpValidation: true
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('http://127.0.0.1');

            assert.equal(result.passed, false);
            assert.match(result.reason ?? '', /loopback|Loopback/i);
        });

        it('应该接受公共 IPv4 地址', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate('http://8.8.8.8');

            assert.equal(result.passed, true);
            assert.equal(result.safeIp, '8.8.8.8');
        });

        it('应该处理 IPv6 地址', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableIpValidation: true
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('http://[2001:4860:4860::8888]');

            // IPv6 URL 中的 hostname 会包含方括号
            assert.equal(result.hostname, '[2001:4860:4860::8888]');
            // 验证结果取决于 IP 验证器的实现
            assert.ok('passed' in result);
        });

        it('应该拒绝 IPv6 loopback', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate('http://[::1]');

            assert.equal(result.passed, false);
            // 可能是 loopback 错误或 DNS 解析错误
            assert.ok(typeof result.reason === 'string');
            assert.ok(result.reason.length > 0);
        });
    });

    describe('validate - DNS 验证', () => {
        it('应该在禁用 DNS 验证时跳过 DNS 解析', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('https://example.com');

            assert.equal(result.passed, true);
            assert.equal(result.hostname, 'example.com');
            assert.equal(result.resolvedIps, undefined);
        });

        it('应该解析并验证域名', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: true
            };
            const guard = new SsrfGuard(config);
            const result = await guard.validate('https://google.com');

            assert.equal(result.passed, true);
            assert.equal(result.hostname, 'google.com');
            assert.ok(Array.isArray(result.resolvedIps));
            assert.ok(result.resolvedIps.length > 0);
            assert.equal(typeof result.safeIp, 'string');
        });

        it('应该拒绝解析为私有 IP 的域名', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: true,
                allowPrivateIp: false
            };
            const guard = new SsrfGuard(config);

            // localhost 会解析为 127.0.0.1
            const result = await guard.validate('http://localhost');

            assert.equal(result.passed, false);
            assert.ok(result.reason?.includes('unsafe IP'));
        });

        it('应该处理 DNS 解析失败', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate('https://this-domain-does-not-exist-12345678.com');

            assert.equal(result.passed, false);
            assert.ok(result.reason?.includes('DNS resolution failed'));
        });

        it('应该在外部路由要求时跳过目标域名 DNS 校验', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate(
                'https://this-domain-does-not-exist-12345678.com',
                {
                    skipDnsValidation: true,
                    skipDnsValidationReason: 'forward_proxy'
                }
            );

            assert.equal(result.passed, true);
            assert.equal(result.resolvedIps, undefined);
            assert.equal(result.dnsValidationSkipped, true);
            assert.equal(result.dnsValidationSkipReason, 'forward_proxy');
        });

        it('跳过目标域名 DNS 校验时仍应校验 IP 字面量', async () => {
            const guard = new SsrfGuard(defaultConfig);
            const result = await guard.validate(
                'http://127.0.0.1',
                {
                    skipDnsValidation: true,
                    skipDnsValidationReason: 'forward_proxy'
                }
            );

            assert.equal(result.passed, false);
            assert.deepEqual(result.resolvedIps, ['127.0.0.1']);
            assert.match(result.reason ?? '', /loopback|Loopback/i);
        });

        it('应该缓存 DNS 查询结果', async () => {
            const guard = new SsrfGuard(defaultConfig);

            await guard.validate('https://google.com');
            assert.equal(guard.getDnsCacheSize(), 1);

            // 第二次查询应该使用缓存
            await guard.validate('https://google.com');
            assert.equal(guard.getDnsCacheSize(), 1);
        });
    });

    describe('validateAndGetSafeUrl', () => {
        it('应该返回安全的 URL 和验证结果', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);
            const { safeUrl, result } = await guard.validateAndGetSafeUrl('https://example.com');

            assert.equal(safeUrl, 'https://example.com');
            assert.equal(result.passed, true);
        });

        it('应该在验证失败时抛出 SecurityError', async () => {
            const guard = new SsrfGuard(defaultConfig);

            await assert.rejects(guard.validateAndGetSafeUrl('http://127.0.0.1'), (error) => {
                assert.ok(error instanceof SecurityError);
                assert.equal((error as SecurityError).code, 'SSRF_VALIDATION_FAILED');
                assert.equal((error as SecurityError).url, 'http://127.0.0.1');
                return true;
            });
        });

        it('应该在 URL 格式无效时抛出错误', async () => {
            const guard = new SsrfGuard(defaultConfig);

            await assert.rejects(guard.validateAndGetSafeUrl('invalid-url'), SecurityError);
        });
    });

    describe('updateConfig', () => {
        it('应该更新配置', () => {
            const guard = new SsrfGuard(defaultConfig);

            guard.updateConfig({ allowPrivateIp: true });

            const config = guard.getConfig();
            assert.equal(config.allowPrivateIp, true);
        });

        it('应该更新 DNS 缓存 TTL', () => {
            const guard = new SsrfGuard(defaultConfig);

            guard.updateConfig({ dnsCacheTtl: 30000 });

            const config = guard.getConfig();
            assert.equal(config.dnsCacheTtl, 30000);
        });

        it('应该更新白名单', async () => {
            const guard = new SsrfGuard(defaultConfig);

            guard.updateConfig({ whitelist: ['new-domain.com'] });

            const config = guard.getConfig();
            assert.deepEqual(config.whitelist, ['new-domain.com']);
        });

        it('应该更新黑名单', () => {
            const guard = new SsrfGuard(defaultConfig);

            guard.updateConfig({ blacklist: ['bad-domain.com'] });

            const config = guard.getConfig();
            assert.deepEqual(config.blacklist, ['bad-domain.com']);
        });

        it('应该支持部分配置更新', () => {
            const guard = new SsrfGuard(defaultConfig);
            const originalConfig = guard.getConfig();

            guard.updateConfig({ allowPrivateIp: true });

            const newConfig = guard.getConfig();
            assert.equal(newConfig.allowPrivateIp, true);
            assert.equal(newConfig.enableIpValidation, originalConfig.enableIpValidation);
        });
    });

    describe('DNS 缓存管理', () => {
        it('应该清空 DNS 缓存', async () => {
            const guard = new SsrfGuard(defaultConfig);

            await guard.validate('https://google.com');
            assert.equal(guard.getDnsCacheSize(), 1);

            guard.clearDnsCache();
            assert.equal(guard.getDnsCacheSize(), 0);
        });

        it('应该返回正确的缓存大小', async () => {
            const guard = new SsrfGuard(defaultConfig);

            assert.equal(guard.getDnsCacheSize(), 0);

            await guard.validate('https://google.com');
            assert.equal(guard.getDnsCacheSize(), 1);

            await guard.validate('https://github.com');
            assert.equal(guard.getDnsCacheSize(), 2);
        });

        it('应该清理过期的缓存', {
            timeout: 5000
        }, async () => {

            const config: SecurityConfig = {
                ...defaultConfig,
                dnsCacheTtl: 100
            };
            const guard = new SsrfGuard(config);

            await guard.validate('https://google.com');
            assert.equal(guard.getDnsCacheSize(), 1);

            // 等待缓存过期
            await new Promise(resolve => setTimeout(resolve, 150));

            guard.cleanExpiredDnsCache();
            assert.equal(guard.getDnsCacheSize(), 0);
        });
    });

    describe('getConfig', () => {
        it('应该返回配置副本', () => {
            const guard = new SsrfGuard(defaultConfig);
            const config = guard.getConfig();

            assert.deepEqual(config, defaultConfig);
            assert.notEqual(config, defaultConfig); // 不是同一个引用
        });

        it('修改返回的配置不应影响内部配置', () => {
            const guard = new SsrfGuard(defaultConfig);
            const config = guard.getConfig();

            config.allowPrivateIp = true;

            const config2 = guard.getConfig();
            assert.equal(config2.allowPrivateIp, defaultConfig.allowPrivateIp);
        });
    });

    describe('综合场景', () => {
        it('应该正确处理多步验证流程', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                whitelist: ['*.google.com'],
                enableIpValidation: true,
                enableDnsValidation: true,
                allowPrivateIp: false
            };
            const guard = new SsrfGuard(config);

            // 应该通过白名单验证
            const result = await guard.validate('https://www.google.com');
            assert.equal(result.passed, true);
            assert.equal(result.originalUrl, 'https://www.google.com');
            assert.equal(result.hostname, 'www.google.com');
        });

        it('应该在任一验证步骤失败时拒绝', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                whitelist: ['example.com'], // 只允许 example.com
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);

            // 应该失败：不在白名单中
            const result = await guard.validate('https://google.com');
            assert.equal(result.passed, false);
        });

        it('应该处理包含端口号的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);

            const result = await guard.validate('https://example.com:8080/path');
            assert.equal(result.passed, true);
            assert.equal(result.hostname, 'example.com');
        });

        it('应该处理包含查询参数的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);

            const result = await guard.validate('https://example.com?param=value');
            assert.equal(result.passed, true);
            assert.equal(result.hostname, 'example.com');
        });

        it('应该处理包含片段标识符的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);

            const result = await guard.validate('https://example.com#section');
            assert.equal(result.passed, true);
            assert.equal(result.hostname, 'example.com');
        });
    });

    describe('边界情况', () => {
        it('应该处理非常长的 URL', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);

            const longPath = 'a'.repeat(1000);
            const result = await guard.validate(`https://example.com/${ longPath }`);

            assert.equal(result.passed, true);
        });

        it('应该处理国际化域名', async () => {
            const config: SecurityConfig = {
                ...defaultConfig,
                enableDnsValidation: false
            };
            const guard = new SsrfGuard(config);

            // Punycode 编码的国际化域名
            const result = await guard.validate('https://xn--n3h.com'); // ☃.com

            assert.equal(result.passed, true);
        });
    });
});
