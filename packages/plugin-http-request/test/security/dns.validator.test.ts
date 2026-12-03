import assert from 'node:assert/strict';
import { promises as dns } from 'node:dns';
import { beforeEach, it, afterEach, mock } from 'node:test';
import { DnsValidator } from 'nstarter-http-request';
import { mockDnsResolution } from './mock-dns-resolution.js';

beforeEach(() => mockDnsResolution(mock));
afterEach(() => mock.restoreAll());

it('dns: keep IPv4 results and validate lookup fallback when AAAA lookup fails', async (t) => {
    t.mock.method(dns, 'resolve6', async () => {
        throw new Error('ENODATA');
    });
    const validator = new DnsValidator();
    const publicHost = await validator.resolveAndValidate('google.com');
    assert.deepEqual(publicHost.dnsResult.addresses, ['93.184.216.34']);
    assert.equal(publicHost.allValid, true);
    assert.deepEqual(publicHost.invalidIps, []);
    const localHost = await validator.resolveAndValidate('localhost', true);
    assert.equal(localHost.allValid, false);
    assert.deepEqual(localHost.invalidIps, ['127.0.0.1']);
    await assert.rejects(validator.resolve('unknown.example'), /DNS resolution failed/);
});

it('dns: reject mixed address records when any resolved IP is private', async (t) => {
    t.mock.method(dns, 'resolve6', async () => ['fd00::1']);
    const validator = new DnsValidator();
    const blocked = await validator.resolveAndValidate('example.com');
    assert.equal(blocked.allValid, false);
    assert.deepEqual(blocked.invalidIps, ['fd00::1']);
    const allowed = await validator.resolveAndValidate('example.com', true);
    assert.equal(allowed.allValid, true);
});

it('dns: reuse live entries and refresh only expired records', async (t) => {
    let now = 1000;
    t.mock.method(performance, 'now', () => now);
    t.mock.timers.enable({
        apis: ['setTimeout']
    });
    const validator = new DnsValidator(100);
    const first = await validator.resolve('google.com');
    assert.equal(first.ttl, 100);
    assert.equal(await validator.resolve('google.com'), first);
    now += 60;
    t.mock.timers.tick(60);
    const fresh = await validator.resolve('github.com');
    now += 50;
    t.mock.timers.tick(50);
    validator.cleanExpiredCache();
    assert.equal(validator.getCacheSize(), 1);
    assert.equal(await validator.resolve('github.com'), fresh);
    assert.notEqual(await validator.resolve('google.com'), first);
});

it('dns: evict the least recently used entry and clear cached names', async () => {
    const validator = new DnsValidator(0, undefined, 2);
    assert.equal(validator.getMaxCacheSize(), 2);
    await validator.resolve('google.com');
    await validator.resolve('github.com');
    await validator.resolve('google.com');
    await validator.resolve('npmjs.com');
    assert.equal(validator.hasCache('github.com'), false);
    assert.equal(validator.hasCache('google.com'), true);
    validator.clearCacheFor('google.com');
    assert.equal(validator.getCacheSize(), 1);
    validator.clearCache();
    assert.equal(validator.getCacheSize(), 0);
});
