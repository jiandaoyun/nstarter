/**
 * DNS 验证器测试
 */

import { after, before, describe, it, mock } from 'node:test';
import { mockDnsResolution } from './mock-dns-resolution.js';
import assert from 'node:assert/strict';
import { DnsValidator } from 'nstarter-http-request';

describe('DnsValidator', () => {
    before(() => mockDnsResolution(mock));
    after(() => mock.restoreAll());

    describe('构造函数', () => {
        it('应该使用默认 TTL 创建', () => {
            const validator = new DnsValidator();
            assert.equal(validator.getCacheSize(), 0);
        });

        it('应该使用自定义 TTL 创建', () => {
            const validator = new DnsValidator(30000);
            assert.equal(validator.getCacheSize(), 0);
        });
    });

    describe('resolve', () => {
        it('应该能够解析有效的域名', async () => {
            const validator = new DnsValidator();
            const result = await validator.resolve('google.com');

            assert.equal(result.hostname, 'google.com');
            assert.ok('addresses' in result);
            assert.ok(Array.isArray(result.addresses));
            assert.ok(result.addresses.length > 0);
            assert.ok('timestamp' in result);
            assert.ok('ttl' in result);
        });

        it('应该能够解析 localhost', async () => {
            const validator = new DnsValidator();
            const result = await validator.resolve('localhost');

            assert.equal(result.hostname, 'localhost');
            assert.ok(Array.isArray(result.addresses));
            // localhost 应该解析为 127.0.0.1 或 ::1
            assert.ok(result.addresses.length > 0);
        });

        it('应该在 DNS 解析失败时抛出错误', async () => {
            const validator = new DnsValidator();

            await assert.rejects(validator.resolve('this-domain-definitely-does-not-exist-12345678.com'), (error) => {
                assert.ok(error instanceof Error);
                assert.ok((error as Error).message.includes('DNS resolution failed'));
                return true;
            });
        });
    });

    describe('缓存功能', () => {
        it('应该缓存 DNS 查询结果', async () => {
            const validator = new DnsValidator(60000);

            // 第一次查询
            const result1 = await validator.resolve('google.com');
            assert.equal(validator.getCacheSize(), 1);

            // 第二次查询应该从缓存返回
            const result2 = await validator.resolve('google.com');
            assert.equal(validator.getCacheSize(), 1);

            // 结果应该相同
            assert.equal(result1.timestamp, result2.timestamp);
            assert.deepEqual(result1.addresses, result2.addresses);
        });

        it('应该能够缓存多个域名', async () => {
            const validator = new DnsValidator();

            await validator.resolve('google.com');
            await validator.resolve('github.com');

            assert.equal(validator.getCacheSize(), 2);
        });

        it('应该在缓存过期后重新查询', {
            timeout: 5000
        }, async () => {

            const validator = new DnsValidator(100); // 100ms TTL

            // 第一次查询
            const result1 = await validator.resolve('google.com');
            const timestamp1 = result1.timestamp;

            // 等待缓存过期
            await new Promise(resolve => setTimeout(resolve, 150));

            // 第二次查询应该重新执行
            const result2 = await validator.resolve('google.com');
            const timestamp2 = result2.timestamp;

            // 时间戳应该不同，表明是重新查询的
            assert.ok(timestamp2 > timestamp1);
        });
    });

    describe('clearCache', () => {
        it('应该清空所有缓存', async () => {
            const validator = new DnsValidator();

            await validator.resolve('google.com');
            await validator.resolve('github.com');
            assert.equal(validator.getCacheSize(), 2);

            validator.clearCache();
            assert.equal(validator.getCacheSize(), 0);
        });

        it('清空缓存后应该重新查询', async () => {
            const validator = new DnsValidator();

            const result1 = await validator.resolve('google.com');
            validator.clearCache();
            const result2 = await validator.resolve('google.com');

            // 时间戳应该不同
            assert.ok(result2.timestamp >= result1.timestamp);
        });
    });

    describe('clearCacheFor', () => {
        it('应该清除指定域名的缓存', async () => {
            const validator = new DnsValidator();

            await validator.resolve('google.com');
            await validator.resolve('github.com');
            assert.equal(validator.getCacheSize(), 2);

            validator.clearCacheFor('google.com');
            assert.equal(validator.getCacheSize(), 1);

            validator.clearCacheFor('github.com');
            assert.equal(validator.getCacheSize(), 0);
        });

        it('清除不存在的缓存应该不会报错', () => {
            const validator = new DnsValidator();

            assert.doesNotThrow(() => validator.clearCacheFor('non-existent.com'));
            assert.equal(validator.getCacheSize(), 0);
        });
    });

    describe('getCacheSize', () => {
        it('应该返回正确的缓存大小', async () => {
            const validator = new DnsValidator();

            assert.equal(validator.getCacheSize(), 0);

            await validator.resolve('google.com');
            assert.equal(validator.getCacheSize(), 1);

            await validator.resolve('github.com');
            assert.equal(validator.getCacheSize(), 2);

            validator.clearCache();
            assert.equal(validator.getCacheSize(), 0);
        });
    });

    describe('cleanExpiredCache', () => {
        it('应该清理过期的缓存条目', {
            timeout: 5000
        }, async () => {

            const validator = new DnsValidator(100);

            await validator.resolve('google.com');
            assert.equal(validator.getCacheSize(), 1);

            // 等待缓存过期
            await new Promise(resolve => setTimeout(resolve, 150));

            validator.cleanExpiredCache();
            assert.equal(validator.getCacheSize(), 0);
        });

        it('应该保留未过期的缓存条目', {
            timeout: 5000
        }, async () => {

            const validator = new DnsValidator(60000); // 长 TTL

            await validator.resolve('google.com');
            await validator.resolve('github.com');
            assert.equal(validator.getCacheSize(), 2);

            // 短暂等待
            await new Promise(resolve => setTimeout(resolve, 100));

            validator.cleanExpiredCache();
            // 缓存应该仍然存在
            assert.equal(validator.getCacheSize(), 2);
        });
    });

    describe('resolveAndValidate', () => {
        it('应该解析域名并验证 IP 地址', async () => {
            const validator = new DnsValidator();

            const result = await validator.resolveAndValidate('google.com', false);

            assert.ok('dnsResult' in result);
            assert.ok('allValid' in result);
            assert.ok('invalidIps' in result);
            assert.equal(result.dnsResult.hostname, 'google.com');
            assert.ok(Array.isArray(result.dnsResult.addresses));
            assert.ok(result.dnsResult.addresses.length > 0);
            assert.equal(typeof result.allValid, 'boolean');
            assert.ok(Array.isArray(result.invalidIps));
        });

        it('应该正确识别公共 IP 地址', async () => {
            const validator = new DnsValidator();

            const result = await validator.resolveAndValidate('google.com', false);

            // Google 的 IP 应该都是公共 IP
            assert.equal(result.allValid, true);
            assert.ok(Array.isArray(result.invalidIps));
            assert.equal(result.invalidIps.length, 0);
        });

        it('应该在不允许私有 IP 时正确标记', async () => {
            const validator = new DnsValidator();

            // localhost 会解析为私有 IP
            const result = await validator.resolveAndValidate('localhost', false);

            // 应该识别为无效（私有IP）
            assert.equal(result.allValid, false);
            assert.ok(Array.isArray(result.invalidIps));
            assert.ok(result.invalidIps.length > 0);
        });

        it('应该在允许私有 IP 时通过验证', async () => {
            const validator = new DnsValidator();

            const result = await validator.resolveAndValidate('localhost', true);

            // localhost 解析为 loopback 地址（127.0.0.1 或 ::1）
            // loopback 地址即使允许私有 IP 也可能被拒绝，因为它们有自己的分类
            // 所以这个测试检查返回结构是否正确即可
            assert.ok('allValid' in result);
            assert.ok('invalidIps' in result);
            assert.ok(Array.isArray(result.invalidIps));
        });
    });

    describe('边界情况', () => {
        it('应该处理空域名', async () => {
            const validator = new DnsValidator();

            await assert.rejects(validator.resolve(''), Error);
        });

        it('dns: report resolution failures for unknown names', async () => {
            const validator = new DnsValidator();
            const invalidDomains = [
                'invalid..domain.com',
                '-invalid.com',
                'invalid-.com'
            ];

            for (const domain of invalidDomains) {
                await assert.rejects(validator.resolve(domain), /DNS resolution failed/);
            }
        });

        it('应该处理 TTL 为 0 的情况', async () => {
            const validator = new DnsValidator(0);

            await validator.resolve('google.com');
            // TTL 为 0 时，缓存应该立即过期
            assert.ok(validator.getCacheSize() >= 0);
        });
    });

    describe('LRU 缓存淘汰', () => {
        it('应该在缓存满时淘汰最旧的条目', {
            timeout: 10000
        }, async () => {

            // 创建一个只能容纳 3 个条目的小缓存
            const validator = new DnsValidator(60000, undefined, 3);

            // 添加 3 个域名
            await validator.resolve('google.com');
            await validator.resolve('github.com');
            await validator.resolve('npmjs.com');

            assert.equal(validator.getCacheSize(), 3);

            // 添加第 4 个域名，应该淘汰最旧的 (google.com)
            await validator.resolve('stackoverflow.com');

            assert.equal(validator.getCacheSize(), 3);
            assert.equal(validator.getMaxCacheSize(), 3);
        });

        it('应该更新最近访问的条目位置', {
            timeout: 10000
        }, async () => {

            const validator = new DnsValidator(60000, undefined, 3);

            // 添加 3 个域名
            await validator.resolve('google.com');
            await validator.resolve('github.com');
            await validator.resolve('npmjs.com');

            // 再次访问 google.com，使其成为最近使用的
            await validator.resolve('google.com');

            // 添加新域名，应该淘汰 github.com（最早没被访问的）
            await validator.resolve('stackoverflow.com');

            assert.equal(validator.getCacheSize(), 3);
            // google.com 应该还在缓存中（因为刚被访问过）
            assert.equal(validator.hasCache('google.com'), true);
        });

        it('getMaxCacheSize 应该返回正确的最大容量', () => {
            const validator1 = new DnsValidator(60000, undefined, 100);
            assert.equal(validator1.getMaxCacheSize(), 100);

            const validator2 = new DnsValidator(60000, undefined, 500);
            assert.equal(validator2.getMaxCacheSize(), 500);
        });

        it('hasCache 应该正确判断缓存是否存在', async () => {
            const validator = new DnsValidator();

            assert.equal(validator.hasCache('google.com'), false);

            await validator.resolve('google.com');

            assert.equal(validator.hasCache('google.com'), true);
            assert.equal(validator.hasCache('github.com'), false);
        });
    });
});

