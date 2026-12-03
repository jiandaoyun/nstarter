/**
 * IP 验证器测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IpValidator } from 'nstarter-http-request';

describe('IpValidator', () => {
    describe('IPv4 validation', () => {
        it('应该拒绝回环地址', () => {
            const result = IpValidator.validate('127.0.0.1', false);
            assert.equal(result.valid, false);
            assert.equal(result.isLoopback, true);
            assert.match(result.reason ?? '', /loopback/i);
        });

        it('应该在不允许时拒绝私有 IP 地址', () => {
            const privateIps = ['10.0.0.1', '172.16.0.1', '192.168.1.1'];

            for (const ip of privateIps) {
                const result = IpValidator.validate(ip, false);
                assert.equal(result.valid, false);
                assert.equal(result.isPrivate, true);
                assert.match(result.reason ?? '', /private/i);
            }
        });

        it('应该在允许时接受私有 IP 地址', () => {
            const privateIps = ['10.0.0.1', '172.16.0.1', '192.168.1.1'];

            for (const ip of privateIps) {
                const result = IpValidator.validate(ip, true);
                assert.equal(result.valid, true);
                assert.equal(result.isPrivate, true);
            }
        });

        it('应该拒绝链路本地地址', () => {
            const result = IpValidator.validate('169.254.1.1', false);
            assert.equal(result.valid, false);
            assert.equal(result.isLinkLocal, true);
            assert.match(result.reason ?? '', /link-local/i);
        });

        it('应该拒绝多播地址', () => {
            const result = IpValidator.validate('224.0.0.1', false);
            assert.equal(result.valid, false);
            assert.equal(result.isMulticast, true);
            assert.match(result.reason ?? '', /multicast/i);
        });

        it('应该接受公共 IP 地址', () => {
            const publicIps = ['8.8.8.8', '1.1.1.1', '93.184.216.34'];

            for (const ip of publicIps) {
                const result = IpValidator.validate(ip, false);
                assert.equal(result.valid, true);
                assert.equal(result.isPrivate, false);
                assert.equal(result.isLoopback, false);
            }
        });

        it('应该拒绝无效的 IP 地址', () => {
            const invalidIps = ['256.1.1.1', 'not-an-ip', '1.2.3'];

            for (const ip of invalidIps) {
                const result = IpValidator.validate(ip, false);
                assert.equal(result.valid, false);
                assert.match(result.reason ?? '', /invalid/i);
            }
        });
    });

    describe('IPv6 validation', () => {
        it('应该拒绝回环地址', () => {
            const result = IpValidator.validate('::1', false);
            assert.equal(result.valid, false);
            assert.equal(result.isLoopback, true);
        });

        it('应该在不允许时拒绝私有 IPv6 地址', () => {
            const privateIps = ['fc00::1', 'fd00::1'];

            for (const ip of privateIps) {
                const result = IpValidator.validate(ip, false);
                assert.equal(result.valid, false);
                assert.equal(result.isPrivate, true);
            }
        });

        it('应该拒绝链路本地 IPv6 地址', () => {
            const result = IpValidator.validate('fe80::1', false);
            assert.equal(result.valid, false);
            assert.equal(result.isLinkLocal, true);
        });

        it('应该拒绝多播 IPv6 地址', () => {
            const result = IpValidator.validate('ff00::1', false);
            assert.equal(result.valid, false);
            assert.equal(result.isMulticast, true);
        });

        it('应该接受公共 IPv6 地址', () => {
            const publicIps = ['2001:4860:4860::8888', '2606:4700:4700::1111'];

            for (const ip of publicIps) {
                const result = IpValidator.validate(ip, false);
                assert.equal(result.valid, true);
            }
        });
    });

    describe('Batch validation', () => {
        it('应该验证多个 IP', () => {
            const ips = ['8.8.8.8', '127.0.0.1', '192.168.1.1'];
            const results = IpValidator.validateMany(ips, false);

            assert.equal(results.length, 3);
            assert.equal(results[0].valid, true);
            assert.equal(results[1].valid, false);
            assert.equal(results[2].valid, false);
        });

        it('应该检查所有 IP 是否有效', () => {
            const validIps = ['8.8.8.8', '1.1.1.1'];
            const invalidIps = ['8.8.8.8', '127.0.0.1'];

            assert.equal(IpValidator.validateAll(validIps, false), true);
            assert.equal(IpValidator.validateAll(invalidIps, false), false);
        });
    });
});

