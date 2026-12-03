/**
 * 域名匹配工具函数测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DomainUtils } from 'nstarter-http-request';

describe('createDomainMatchers (通配符模式)', () => {
    describe('精确匹配模式', () => {
        it('应该生成精确匹配的正则表达式', () => {
            const domains = ['www.example.com', 'api.github.com'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps.length, 2);
            assert.equal(regexps[0].test('www.example.com'), true);
            assert.equal(regexps[0].test('api.example.com'), false);
            assert.equal(regexps[0].test('www.example.com.cn'), false);
            assert.equal(regexps[0].test('subdomain.www.example.com'), false);

            assert.equal(regexps[1].test('api.github.com'), true);
            assert.equal(regexps[1].test('www.github.com'), false);
        });

        it('应该处理大小写不敏感的域名', () => {
            const domains = ['Example.COM', 'API.GitHub.COM'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps[0].test('example.com'), true);
            assert.equal(regexps[0].test('Example.COM'), true);
            assert.equal(regexps[0].test('EXAMPLE.COM'), true);
            assert.equal(regexps[1].test('api.github.com'), true);
            assert.equal(regexps[1].test('API.GitHub.COM'), true);
        });
    });

    describe('通配符匹配模式', () => {
        it('应该生成 *.domain 的通配符匹配正则（只匹配一级子域名）', () => {
            const domains = ['*.example.com', '*.github.io'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps.length, 2);

            // 应该只匹配一级子域名，不包括根域名和多级子域名
            assert.equal(regexps[0].test('www.example.com'), true); // ✅ 一级子域名
            assert.equal(regexps[0].test('api.example.com'), true); // ✅ 一级子域名
            assert.equal(regexps[0].test('sub.example.com'), true); // ✅ 一级子域名
            assert.equal(regexps[0].test('api.sub.example.com'), false); // ❌ 多级子域名
            assert.equal(regexps[0].test('deep.api.sub.example.com'), false); // ❌ 多级子域名
            assert.equal(regexps[0].test('example.com'), false); // ❌ 不匹配根域名
            assert.equal(regexps[0].test('notexample.com'), false);

            assert.equal(regexps[1].test('user.github.io'), true); // ✅ 一级子域名
            assert.equal(regexps[1].test('docs.user.github.io'), false); // ❌ 多级子域名
            assert.equal(regexps[1].test('github.io'), false); // ❌ 不匹配根域名
        });

        it('应该正确转义特殊字符', () => {
            const domains = ['*.example-test.com'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps[0].test('api.example-test.com'), true);
            assert.equal(regexps[0].test('api.exampleXtest.com'), false); // - 不应被当作通配符
        });

        it('应该处理大小写（通配符模式）', () => {
            const domains = ['*.Example.COM'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps[0].test('api.example.com'), true);
            assert.equal(regexps[0].test('api.Example.COM'), true);
            assert.equal(regexps[0].test('API.EXAMPLE.COM'), true);
            assert.equal(regexps[0].test('example.com'), false);
        });
    });

    describe('混合模式', () => {
        it('应该正确处理多种模式的混合', () => {
            const domains = [
                'exact.example.com',    // 精确匹配
                '*.suffix.com',         // 通配符匹配（一级子域名）
                'api.test.com'          // 精确匹配
            ];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps.length, 3);

            // 精确匹配
            assert.equal(regexps[0].test('exact.example.com'), true);
            assert.equal(regexps[0].test('other.example.com'), false);

            // 通配符匹配（只匹配一级子域名）
            assert.equal(regexps[1].test('www.suffix.com'), true); // ✅ 一级子域名
            assert.equal(regexps[1].test('api.www.suffix.com'), false); // ❌ 多级子域名
            assert.equal(regexps[1].test('suffix.com'), false); // ❌ 不匹配根域名

            // 精确匹配
            assert.equal(regexps[2].test('api.test.com'), true);
            assert.equal(regexps[2].test('www.test.com'), false);
        });
    });

    describe('特殊字符转义', () => {
        it('应该正确转义正则表达式特殊字符（精确匹配）', () => {
            const domains = [
                'test[bracket].com',
                'test(paren).com',
                'test+plus.com',
                'test?question.com'
            ];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps[0].test('test[bracket].com'), true);
            assert.equal(regexps[1].test('test(paren).com'), true);
            assert.equal(regexps[2].test('test+plus.com'), true);
            assert.equal(regexps[3].test('test?question.com'), true);

            // 特殊字符不应作为正则通配符
            assert.equal(regexps[0].test('testXbracketY.com'), false);
        });

        it('应该正确转义通配符模式中的特殊字符', () => {
            const domains = ['*.test-site.com', '*.test_site.com'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps[0].test('api.test-site.com'), true);
            assert.equal(regexps[0].test('api.testXsite.com'), false);
            assert.equal(regexps[1].test('api.test_site.com'), true);
        });
    });

    describe('空数组和边界情况', () => {
        it('应该处理空数组', () => {
            const domains: string[] = [];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.ok(Array.isArray(regexps));
            assert.equal(regexps.length, 0);
        });

        it('应该处理单个域名', () => {
            const domains = ['single.com'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps.length, 1);
            assert.equal(regexps[0].test('single.com'), true);
            assert.equal(regexps[0].test('api.single.com'), false);
        });

        it('应该处理带空格的域名（自动 trim）', () => {
            const domains = [' example.com ', ' *.test.com '];
            const regexps = DomainUtils.createDomainMatchers(domains);

            assert.equal(regexps[0].test('example.com'), true);
            assert.equal(regexps[1].test('api.test.com'), true);
        });

        it('应该正确区分精确匹配和通配符匹配', () => {
            const domains = ['example.com', '*.example.com'];
            const regexps = DomainUtils.createDomainMatchers(domains);

            // 精确匹配：只匹配 example.com
            assert.equal(regexps[0].test('example.com'), true);
            assert.equal(regexps[0].test('api.example.com'), false);

            // 通配符匹配：只匹配一级子域名，不匹配根域名和多级子域名
            assert.equal(regexps[1].test('api.example.com'), true); // ✅ 一级子域名
            assert.equal(regexps[1].test('www.example.com'), true); // ✅ 一级子域名
            assert.equal(regexps[1].test('test.api.example.com'), false); // ❌ 多级子域名
            assert.equal(regexps[1].test('example.com'), false); // ❌ 根域名
        });
    });
});

describe('createLegacyDomainMatchers (传统模式，用于正向代理)', () => {
    describe('精确匹配模式', () => {
        it('应该生成精确匹配的正则表达式', () => {
            const domains = ['www.example.com', 'api.github.com'];
            const regexps = DomainUtils.createLegacyDomainMatchers(domains);

            assert.equal(regexps.length, 2);
            assert.equal(regexps[0].test('www.example.com'), true);
            assert.equal(regexps[0].test('api.example.com'), false);
            assert.equal(regexps[0].test('www.example.com.cn'), false);
            assert.equal(regexps[0].test('subdomain.www.example.com'), false);

            assert.equal(regexps[1].test('api.github.com'), true);
            assert.equal(regexps[1].test('www.github.com'), false);
        });

        it('应该处理大小写不敏感的域名', () => {
            const domains = ['Example.COM', 'API.GitHub.COM'];
            const regexps = DomainUtils.createLegacyDomainMatchers(domains);

            assert.equal(regexps[0].test('example.com'), true);
            assert.equal(regexps[0].test('Example.COM'), true);
            assert.equal(regexps[0].test('EXAMPLE.COM'), true);
            assert.equal(regexps[1].test('api.github.com'), true);
            assert.equal(regexps[1].test('API.GitHub.COM'), true);
        });
    });

    describe('后缀匹配模式', () => {
        it('应该生成以点开头的后缀匹配正则', () => {
            const domains = ['.example.com', '.github.io'];
            const regexps = DomainUtils.createLegacyDomainMatchers(domains);

            assert.equal(regexps.length, 2);

            // 应该匹配以该后缀结尾的域名
            assert.equal(regexps[0].test('www.example.com'), true);
            assert.equal(regexps[0].test('.example.com'), true);
            assert.equal(regexps[0].test('sub.example.com'), true);
            assert.equal(regexps[0].test('api.sub.example.com'), true);
            assert.equal(regexps[0].test('deep.api.sub.example.com'), true);
            assert.equal(regexps[0].test('example.com'), false); // 不匹配根域名
            assert.equal(regexps[0].test('notexample.com'), false);

            assert.equal(regexps[1].test('.github.io'), true);
            assert.equal(regexps[1].test('user.github.io'), true);
            assert.equal(regexps[1].test('docs.user.github.io'), true);
            assert.equal(regexps[1].test('github.io'), false);
        });

        it('应该正确转义特殊字符', () => {
            const domains = ['.example-test.com'];
            const regexps = DomainUtils.createLegacyDomainMatchers(domains);

            assert.equal(regexps[0].test('.example-test.com'), true);
            assert.equal(regexps[0].test('.exampleXtest.com'), false);
        });
    });

    describe('前缀匹配模式', () => {
        it('应该生成以点结尾的前缀匹配正则', () => {
            const domains = ['192.168.0.', '172.16.'];
            const regexps = DomainUtils.createLegacyDomainMatchers(domains);

            assert.equal(regexps.length, 2);

            assert.equal(regexps[0].test('192.168.0.'), true);
            assert.equal(regexps[0].test('192.168.0.1'), true);
            assert.equal(regexps[0].test('192.168.0.255'), true);
            assert.equal(regexps[0].test('192.168.1.1'), false);
            assert.equal(regexps[0].test('10.0.0.1'), false);

            assert.equal(regexps[1].test('172.16.'), true);
            assert.equal(regexps[1].test('172.16.0.1'), true);
            assert.equal(regexps[1].test('172.17.0.1'), false);
        });
    });

    describe('混合模式', () => {
        it('应该正确处理多种模式的混合', () => {
            const domains = [
                'exact.example.com',    // 精确匹配
                '.suffix.com',          // 后缀匹配
                '192.168.'              // 前缀匹配
            ];
            const regexps = DomainUtils.createLegacyDomainMatchers(domains);

            assert.equal(regexps.length, 3);

            // 精确匹配
            assert.equal(regexps[0].test('exact.example.com'), true);
            assert.equal(regexps[0].test('other.example.com'), false);

            // 后缀匹配
            assert.equal(regexps[1].test('.suffix.com'), true);
            assert.equal(regexps[1].test('www.suffix.com'), true);
            assert.equal(regexps[1].test('suffix.com'), false);

            // 前缀匹配
            assert.equal(regexps[2].test('192.168.1.1'), true);
            assert.equal(regexps[2].test('10.0.0.1'), false);
        });
    });
});

