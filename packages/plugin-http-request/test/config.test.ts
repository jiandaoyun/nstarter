/**
 * 配置管理测试
 */

import { expect } from 'chai';
import {
    EClientAdapter,
    mergeConfig,
    validateConfig
} from '../src';


describe('Config', () => {
    describe('mergeConfig', () => {
        it('应该在未提供用户配置时使用默认配置', () => {
            const config = mergeConfig();
            expect(config.adapter).to.equal('axios');
            expect(config.security.enableDnsValidation).to.be.false;
            expect(config.security.enableIpValidation).to.be.false;
            expect(config.security.allowPrivateIp).to.be.false;
            expect(config.security.rejectUnauthorized).to.be.true;
            expect(config.request.timeout).to.be.undefined;
            expect(config.request.maxRequestBodySize).to.equal(10 * 1024 * 1024);
            expect(config.request.maxResponseBodySize).to.equal(50 * 1024 * 1024);
        });

        it('应该将用户配置与默认配置合并', () => {
            const config = mergeConfig({
                adapter: EClientAdapter.undici,
                security: {
                    allowPrivateIp: true
                }
            });

            expect(config.adapter).to.equal(EClientAdapter.undici);
            expect(config.security.allowPrivateIp).to.be.true;
            expect(config.security.enableDnsValidation).to.be.false; // default
        });

        it('应该保留嵌套配置', () => {
            const config = mergeConfig({
                security: {
                    whitelist: ['example.com'],
                    blacklist: ['bad.com']
                }
            });

            expect(config.security.whitelist).to.deep.equal(['example.com']);
            expect(config.security.blacklist).to.deep.equal(['bad.com']);
        });

        it('应该允许自定义安全配置', () => {
            const config = mergeConfig({
                security: {
                    rejectUnauthorized: false
                }
            });

            expect(config.security.rejectUnauthorized).to.be.false;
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

            expect(config.security.rejectUnauthorized).to.be.true;
            expect(config.logging.bodyMaxLength).to.equal(1024 * 1024);
            expect(config.request.maxRedirects).to.equal(5);
            expect(config.request.maxResponseBodySize).to.equal(50 * 1024 * 1024);
        });

        it('应该在用户配置为 null 时使用默认配置', () => {
            const config = mergeConfig(null as any);

            expect(config.adapter).to.equal('axios');
            expect(config.request.maxResponseBodySize).to.equal(50 * 1024 * 1024);
        });
    });

    describe('validateConfig', () => {
        it('应该接受有效配置', () => {
            const config = mergeConfig();
            expect(() => validateConfig(config)).to.not.throw();
        });

        it('应该拒绝无效的适配器', () => {
            const config = mergeConfig({ adapter: 'invalid' as any });
            expect(() => validateConfig(config)).to.throw(/invalid adapter/i);
        });

        it('应该拒绝负数超时', () => {
            const config = mergeConfig({ request: { timeout: -1 } as any });
            expect(() => validateConfig(config)).to.throw(/timeout/i);
        });

        it('应该拒绝 0 超时', () => {
            const config = mergeConfig({ request: { timeout: 0 } });

            expect(config.request.timeout).to.equal(0);
            expect(() => validateConfig(config)).to.throw(/timeout/i);
        });

        it('应该拒绝负数重试次数', () => {
            const config = mergeConfig({ request: { retries: -1 } as any });
            expect(() => validateConfig(config)).to.throw(/retries/i);
        });

        it('应该拒绝负数 DNS 缓存 TTL', () => {
            const config = mergeConfig({ security: { dnsCacheTtl: -1 } });
            expect(() => validateConfig(config)).to.throw(/dns cache ttl/i);
        });

        it('应该拒绝超过最大值的 DNS 缓存 TTL（24 小时）', () => {
            const maxTtl = 24 * 60 * 60 * 1000; // 24 hours
            const config = mergeConfig({ security: { dnsCacheTtl: maxTtl + 1 } });
            expect(() => validateConfig(config)).to.throw(/dns cache ttl.*exceed.*24 hours/i);
        });

        it('应该接受最大值的 DNS 缓存 TTL（5 分钟）', () => {
            const maxTtl = 5 * 60 * 1000; // 5 minutes
            const config = mergeConfig({ security: { dnsCacheTtl: maxTtl } });
            expect(() => validateConfig(config)).to.not.throw();
        });

        it('应该拒绝负数重试延迟', () => {
            const config = mergeConfig({ request: { retryDelay: -1 } as any });
            expect(() => validateConfig(config)).to.throw(/retry delay/i);
        });

        it('应该拒绝负数最大重定向次数', () => {
            const config = mergeConfig({ request: { maxRedirects: -1 } as any });
            expect(() => validateConfig(config)).to.throw(/max redirects/i);
        });

        for (const size of [0, -2, -10]) {
            it(`应该拒绝最大请求体大小 ${ size }`, () => {
                const config = mergeConfig({ request: { maxRequestBodySize: size } });
                expect(() => validateConfig(config)).to.throw(/max request body size/i);
            });

            it(`应该拒绝最大响应体大小 ${ size }`, () => {
                const config = mergeConfig({ request: { maxResponseBodySize: size } });
                expect(() => validateConfig(config)).to.throw(/max response body size/i);
            });
        }

        it('应该拒绝非正数日志体最大长度', () => {
            const config = mergeConfig({ logging: { bodyMaxLength: 0 } as any });
            expect(() => validateConfig(config)).to.throw(/body max length/i);
        });
    });
});
