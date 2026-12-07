import assert from 'node:assert/strict';
import { it } from 'node:test';
import { DomainUtils } from 'nstarter-http-request';

it('domain: match exact names and single-level wildcards', () => {
    assert.deepEqual(DomainUtils.createDomainMatchers([]), []);
    const [exact, wildcard] = DomainUtils.createDomainMatchers([' example.com ', '*.example.com']);
    const cases = [
        ['Example.COM', true, false],
        ['api.EXAMPLE.com', false, true],
        ['a.b.example.com', false, false],
        ['notexample.com', false, false],
        ['example.com.cn', false, false],
        ['exampleXcom', false, false]
    ] as const;
    for (const [hostname, matchesExact, matchesWildcard] of cases) {
        assert.equal(exact.test(hostname), matchesExact, hostname);
        assert.equal(wildcard.test(hostname), matchesWildcard, hostname);
    }
});

it('domain: treat regular expression metacharacters as literals', () => {
    for (const label of ['a[b]', 'a(b)', 'a+b', 'a?b', 'a-b']) {
        const domain = label + '.example';
        const [exact, wildcard] = DomainUtils.createDomainMatchers([domain, '*.' + domain]);
        assert.ok(exact.test(domain), domain);
        assert.ok(wildcard.test('api.' + domain), domain);
        assert.equal(exact.test('ab.example'), false, domain);
        assert.equal(wildcard.test('api.ab.example'), false, domain);
    }
});

it('proxy: preserve legacy exact, suffix and prefix matching', () => {
    const [exact, suffix, prefix] = DomainUtils.createLegacyDomainMatchers([
        'example.com',
        '.example.com',
        '172.168.0.'
    ]);
    assert.ok(exact.test('EXAMPLE.com'));
    assert.equal(exact.test('api.example.com'), false);
    assert.ok(suffix.test('a.b.EXAMPLE.com'));
    assert.equal(suffix.test('example.com'), false);
    assert.equal(suffix.test('a.exampleXcom'), false);
    assert.ok(prefix.test('172.168.0.1'));
    assert.equal(prefix.test('1172.168.0.1'), false);
});
