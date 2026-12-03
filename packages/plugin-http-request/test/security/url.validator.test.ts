/**
 * URL 验证器测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UrlValidator } from 'nstarter-http-request';

describe('UrlValidator', () => {
    describe('Basic validation', () => {
        it('应该接受有效的 HTTP URL', () => {
            const validator = new UrlValidator();
            const result = validator.validate('http://example.com');
            assert.equal(result.valid, true);
        });

        it('应该接受有效的 HTTPS URL', () => {
            const validator = new UrlValidator();
            const result = validator.validate('https://example.com');
            assert.equal(result.valid, true);
        });

        it('应该拒绝无效的 URL', () => {
            const validator = new UrlValidator();
            const result = validator.validate('not-a-url');
            assert.equal(result.valid, false);
            assert.match(result.reason ?? '', /invalid url/i);
        });

        it('应该拒绝非 HTTP 协议', () => {
            const validator = new UrlValidator();
            const protocols = ['ftp://example.com', 'file:///etc/passwd', 'gopher://example.com'];

            for (const url of protocols) {
                const result = validator.validate(url);
                assert.equal(result.valid, false);
                assert.match(result.reason ?? '', /protocol/i);
            }
        });
    });

    describe('Whitelist validation', () => {
        it('应该接受白名单中的 URL', () => {
            const validator = new UrlValidator(['example.com']);
            const result = validator.validate('https://example.com/path');
            assert.equal(result.valid, true);
            assert.equal(result.inWhitelist, true);
        });

        it('应该拒绝不在白名单中的 URL', () => {
            const validator = new UrlValidator(['example.com']);
            const result = validator.validate('https://other.com');
            assert.equal(result.valid, false);
            assert.match(result.reason ?? '', /not in whitelist/i);
        });

        it('应该支持域名模式组合', () => {
            // 使用组合模式：精确匹配 + 通配符匹配 = 匹配根域名和所有子域名
            const validator = new UrlValidator(['example.com', '*.example.com']);

            assert.equal(validator.validate('https://example.com').valid, true);
            assert.equal(validator.validate('https://api.example.com').valid, true);
            assert.equal(validator.validate('https://www.example.com').valid, true);
            assert.equal(validator.validate('https://other.com').valid, false);
        });
    });

    describe('Blacklist validation', () => {
        it('应该拒绝黑名单中的 URL', () => {
            const validator = new UrlValidator([], ['bad.com']);
            const result = validator.validate('https://bad.com');
            assert.equal(result.valid, false);
            assert.equal(result.inBlacklist, true);
            assert.match(result.reason ?? '', /blacklist/i);
        });

        it('应该接受不在黑名单中的 URL', () => {
            const validator = new UrlValidator([], ['bad.com']);
            const result = validator.validate('https://good.com');
            assert.equal(result.valid, true);
            assert.equal(result.inBlacklist, false);
        });

        it('应该支持黑名单中的域名模式', () => {
            const validator = new UrlValidator([], ['bad.com', '*.bad.com']);

            assert.equal(validator.validate('https://bad.com').valid, false);
            assert.equal(validator.validate('https://api.bad.com').valid, false);
            assert.equal(validator.validate('https://good.com').valid, true);
        });
    });

    describe('Whitelist mode priority', () => {
        it('应该优先使用白名单模式', () => {
            const validator = new UrlValidator(['example.com', '*.example.com'], ['tmp.example.com']);
            const result = validator.validate('https://tmp.example.com');
            assert.equal(result.valid, false);
        });
    });

    describe('Dynamic list management', () => {
        it('应该允许添加到白名单', () => {
            const validator = new UrlValidator();
            validator.addToWhitelist('example.com');

            const result = validator.validate('https://example.com');
            assert.equal(result.valid, true);
        });

        it('应该允许添加多个项目到白名单', () => {
            const validator = new UrlValidator();
            validator.addToWhitelist('example.com', 'test.com', 'demo.com');

            assert.equal(validator.getWhitelist().length, 3);
            assert.equal(validator.validate('https://example.com').valid, true);
            assert.equal(validator.validate('https://test.com').valid, true);
            assert.equal(validator.validate('https://demo.com').valid, true);
        });

        it('应该允许添加到黑名单', () => {
            const validator = new UrlValidator();
            validator.addToBlacklist('bad.com');

            const result = validator.validate('https://bad.com');
            assert.equal(result.valid, false);
            assert.equal(result.inBlacklist, true);
        });

        it('应该允许添加多个项目到黑名单', () => {
            const validator = new UrlValidator();
            validator.addToBlacklist('bad1.com', 'bad2.com', 'bad3.com');

            assert.equal(validator.getBlacklist().length, 3);
            assert.equal(validator.validate('https://bad1.com').valid, false);
            assert.equal(validator.validate('https://bad2.com').valid, false);
            assert.equal(validator.validate('https://bad3.com').valid, false);
        });

        it('应该允许从白名单中移除', () => {
            const validator = new UrlValidator(['example.com']);
            validator.removeFromWhitelist('example.com');

            const result = validator.validate('https://example.com');
            assert.equal(result.valid, true); // No whitelist, so allowed
        });

        it('应该允许从白名单中移除多个项目', () => {
            const validator = new UrlValidator(['example.com', 'test.com', 'demo.com']);
            validator.removeFromWhitelist('example.com', 'test.com');

            assert.equal(validator.getWhitelist().length, 1);
            assert.deepEqual(validator.getWhitelist(), ['demo.com']);
        });

        it('应该允许从黑名单中移除', () => {
            const validator = new UrlValidator([], ['bad.com']);
            validator.removeFromBlacklist('bad.com');

            const result = validator.validate('https://bad.com');
            assert.equal(result.valid, true);
            assert.equal(result.inBlacklist, false);
        });

        it('应该允许从黑名单中移除多个项目', () => {
            const validator = new UrlValidator([], ['bad1.com', 'bad2.com', 'bad3.com']);
            validator.removeFromBlacklist('bad1.com', 'bad3.com');

            assert.equal(validator.getBlacklist().length, 1);
            assert.deepEqual(validator.getBlacklist(), ['bad2.com']);
        });

        it('应该允许设置白名单', () => {
            const validator = new UrlValidator(['old.com']);
            validator.setWhitelist(['new.com', 'example.com']);

            assert.deepEqual(validator.getWhitelist(), ['new.com', 'example.com']);
            assert.equal(validator.validate('https://old.com').valid, false);
            assert.equal(validator.validate('https://new.com').valid, true);
        });

        it('应该允许设置黑名单', () => {
            const validator = new UrlValidator([], ['old-bad.com']);
            validator.setBlacklist(['new-bad.com', 'another-bad.com']);

            assert.deepEqual(validator.getBlacklist(), ['new-bad.com', 'another-bad.com']);
            assert.equal(validator.validate('https://old-bad.com').valid, true);
            assert.equal(validator.validate('https://new-bad.com').valid, false);
        });

        it('应该允许清空列表', () => {
            const validator = new UrlValidator(['example.com'], ['bad.com']);
            validator.clearWhitelist();
            validator.clearBlacklist();

            assert.equal(validator.getWhitelist().length, 0);
            assert.equal(validator.getBlacklist().length, 0);
        });

        it('应该返回列表的副本', () => {
            const validator = new UrlValidator(['example.com'], ['bad.com']);
            const whitelist = validator.getWhitelist();
            const blacklist = validator.getBlacklist();

            // 修改返回的数组不应影响内部状态
            whitelist.push('new.com');
            blacklist.push('new-bad.com');

            assert.deepEqual(validator.getWhitelist(), ['example.com']);
            assert.deepEqual(validator.getBlacklist(), ['bad.com']);
        });
    });

    describe('Pattern matching', () => {
        it('应该不区分大小写', () => {
            const validator = new UrlValidator(['Example.COM']);

            assert.equal(validator.validate('https://example.com').valid, true);
            assert.equal(validator.validate('https://EXAMPLE.COM').valid, true);
            assert.equal(validator.validate('https://Example.Com').valid, true);
        });

        it('应该处理精确域名匹配', () => {
            const validator = new UrlValidator(['example.com']);

            assert.equal(validator.validate('https://example.com').valid, true);
            assert.equal(validator.validate('https://sub.example.com').valid, false);
            assert.equal(validator.validate('https://example.com.cn').valid, false);
        });

        it('应该正确处理通配符模式', () => {
            const validator = new UrlValidator(['*.example.com']);

            assert.equal(validator.validate('https://api.example.com').valid, true); // ✅ 一级子域名
            assert.equal(validator.validate('https://www.example.com').valid, true); // ✅ 一级子域名
            assert.equal(validator.validate('https://deep.sub.example.com').valid, false); // ❌ 多级子域名
            assert.equal(validator.validate('https://example.com').valid, false); // ❌ 根域名
            assert.equal(validator.validate('https://notexample.com').valid, false);
        });

        it('应该处理精确匹配和通配符模式的组合', () => {
            const validator = new UrlValidator(['example.com', '*.example.com']);

            assert.equal(validator.validate('https://example.com').valid, true); // ✅ 精确匹配
            assert.equal(validator.validate('https://api.example.com').valid, true); // ✅ 通配符匹配一级子域名
            assert.equal(validator.validate('https://www.example.com').valid, true); // ✅ 通配符匹配一级子域名
            assert.equal(validator.validate('https://v2.api.example.com').valid, false); // ❌ 多级子域名不匹配
            assert.equal(validator.validate('https://notexample.com').valid, false);
        });
    });

    describe('Edge cases', () => {
        it('应该处理空的白名单和黑名单', () => {
            const validator = new UrlValidator([], []);

            assert.equal(validator.validate('https://any.com').valid, true);
        });

        it('应该处理带端口的 URL', () => {
            const validator = new UrlValidator(['example.com']);

            assert.equal(validator.validate('https://example.com:8080').valid, true);
        });

        it('应该处理带路径的 URL', () => {
            const validator = new UrlValidator(['example.com']);

            assert.equal(validator.validate('https://example.com/path/to/resource').valid, true);
        });

        it('应该处理带查询参数的 URL', () => {
            const validator = new UrlValidator(['example.com']);

            assert.equal(validator.validate('https://example.com?param=value').valid, true);
        });

        it('应该处理带片段的 URL', () => {
            const validator = new UrlValidator(['example.com']);

            assert.equal(validator.validate('https://example.com#section').valid, true);
        });

        it('应该拒绝同时出现在白名单和黑名单中的 URL', () => {
            const validator = new UrlValidator(['example.com', '*.example.com'], ['bad.example.com']);

            // 在白名单中，但也在黑名单中
            const result = validator.validate('https://bad.example.com');
            assert.equal(result.valid, false);
            assert.equal(result.inWhitelist, true);
            assert.equal(result.inBlacklist, true);
        });
    });
});

