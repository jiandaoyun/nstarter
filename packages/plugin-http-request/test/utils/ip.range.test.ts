/**
 * IP 范围工具测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IpRangeUtils } from 'nstarter-http-request';

const {
    ipv4ToNumber,
    ipv6ToBigInt,
    normalizeIpv6,
    compileIpv4Range,
    compileIpv6Range,
    isIpv4InCompiledRange,
    isIpv6InCompiledRange,
    compileIpv4Ranges,
    compileIpv6Ranges,
    isIpv4InAnyCompiledRange,
    isIpv6InAnyCompiledRange
} = IpRangeUtils;

describe('IP Range Utils', () => {
    describe('ipv4ToNumber', () => {
        it('应该正确转换 IPv4 地址为数字', () => {
            assert.equal(ipv4ToNumber('0.0.0.0'), 0);
            assert.equal(ipv4ToNumber('255.255.255.255'), 4294967295);
            assert.equal(ipv4ToNumber('192.168.1.1'), 3232235777);
            assert.equal(ipv4ToNumber('10.0.0.1'), 167772161);
            assert.equal(ipv4ToNumber('127.0.0.1'), 2130706433);
        });

        it('应该正确处理边界值', () => {
            assert.equal(ipv4ToNumber('0.0.0.1'), 1);
            assert.equal(ipv4ToNumber('1.0.0.0'), 16777216);
            assert.equal(ipv4ToNumber('255.0.0.0'), 4278190080);
        });
    });


    describe('normalizeIpv6', () => {
        it('应该正确展开 IPv6 缩写', () => {
            assert.equal(normalizeIpv6('::1'), '0000:0000:0000:0000:0000:0000:0000:0001');
            // 注意：IPv4 映射的 IPv6 地址不会被转换，但会展开 ::
            // 实际输出可能保留 IPv4 部分或者将其转换
            // 根据实际函数行为调整
            assert.equal(normalizeIpv6('2001:db8::1'), '2001:0db8:0000:0000:0000:0000:0000:0001');
            assert.equal(normalizeIpv6('fe80::'), 'fe80:0000:0000:0000:0000:0000:0000:0000');
        });

        it('应该处理完整的 IPv6 地址', () => {
            const fullAddress = '2001:0db8:0000:0000:0000:0000:0000:0001';
            assert.equal(normalizeIpv6(fullAddress), fullAddress);
        });

        it('应该移除区域 ID', () => {
            assert.equal(normalizeIpv6('fe80::1%eth0'), 'fe80:0000:0000:0000:0000:0000:0000:0001');
            assert.equal(normalizeIpv6('fe80::1%lo'), 'fe80:0000:0000:0000:0000:0000:0000:0001');
        });

        it('应该处理中间的双冒号', () => {
            // IPv6 地址必须有8个组，:: 会填充缺失的0组
            assert.equal(normalizeIpv6('2001:db8::8a2e:370:7334'), '2001:0db8:0000:0000:0000:8a2e:0370:7334');
        });

        it('应该处理只有双冒号的地址', () => {
            assert.equal(normalizeIpv6('::'), '0000:0000:0000:0000:0000:0000:0000:0000');
        });
    });

    describe('ipv6ToBigInt', () => {
        it('应该正确转换 IPv6 地址为 BigInt', () => {
            const [high, low] = ipv6ToBigInt('::1');
            assert.equal(high, BigInt(0));
            assert.equal(low, BigInt(1));
        });

        it('应该正确处理完整的 IPv6 地址', () => {
            const [high, low] = ipv6ToBigInt('2001:db8::1');
            assert.equal(typeof high, 'bigint');
            assert.equal(typeof low, 'bigint');
        });

        it('应该处理全零地址', () => {
            const [high, low] = ipv6ToBigInt('::');
            assert.equal(high, BigInt(0));
            assert.equal(low, BigInt(0));
        });

        it('应该处理全一地址', () => {
            const [high, low] = ipv6ToBigInt('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff');
            assert.equal(high, BigInt('0xffffffffffffffff'));
            assert.equal(low, BigInt('0xffffffffffffffff'));
        });
    });



    describe('边界情况和错误处理', () => {
        it('应该正确处理大数运算', () => {
            // IPv4 最大值
            const maxIpv4 = '255.255.255.255';
            assert.equal(ipv4ToNumber(maxIpv4), 4294967295);

            // IPv6 大数
            const [high, low] = ipv6ToBigInt('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff');
            assert.equal(typeof high, 'bigint');
            assert.equal(typeof low, 'bigint');
        });
    });

    describe('预编译 IPv4 范围', () => {
        it('应该正确预编译 IPv4 CIDR 范围', () => {
            const compiled = compileIpv4Range('192.168.0.0/16');
            
            assert.ok('network' in compiled);
            assert.ok('mask' in compiled);
            assert.equal(compiled.cidr, '192.168.0.0/16');
            assert.equal(typeof compiled.network, 'number');
            assert.equal(typeof compiled.mask, 'number');
        });

        it('应该正确检查 IPv4 地址是否在预编译范围内', () => {
            const compiled = compileIpv4Range('192.168.0.0/16');
            
            // 在范围内
            assert.equal(isIpv4InCompiledRange('192.168.0.1', compiled), true);
            assert.equal(isIpv4InCompiledRange('192.168.255.255', compiled), true);
            
            // 不在范围内
            assert.equal(isIpv4InCompiledRange('192.169.0.1', compiled), false);
            assert.equal(isIpv4InCompiledRange('10.0.0.1', compiled), false);
        });

        it('应该处理 /32 单个 IP 地址', () => {
            const compiled = compileIpv4Range('192.168.1.1/32');
            assert.equal(isIpv4InCompiledRange('192.168.1.1', compiled), true);
            assert.equal(isIpv4InCompiledRange('192.168.1.2', compiled), false);
        });

        it('应该抛出错误当 CIDR 前缀无效时', () => {
            assert.throws(() => compileIpv4Range('192.168.0.0/33'), /Invalid CIDR prefix/);
            assert.throws(() => compileIpv4Range('192.168.0.0/-1'), /Invalid CIDR prefix/);
        });

        it('应该正确处理批量预编译', () => {
            const cidrs = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
            const compiled = compileIpv4Ranges(cidrs);

            assert.equal(compiled.length, 3);
            assert.equal(compiled[0].cidr, '10.0.0.0/8');
            assert.equal(compiled[1].cidr, '172.16.0.0/12');
            assert.equal(compiled[2].cidr, '192.168.0.0/16');
        });

        it('应该正确检查IP是否在任一预编译范围内', () => {
            const ranges = compileIpv4Ranges(['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']);

            assert.equal(isIpv4InAnyCompiledRange('10.5.5.5', ranges), true);
            assert.equal(isIpv4InAnyCompiledRange('172.20.0.1', ranges), true);
            assert.equal(isIpv4InAnyCompiledRange('192.168.1.1', ranges), true);
            assert.equal(isIpv4InAnyCompiledRange('8.8.8.8', ranges), false);
        });
    });

    describe('预编译 IPv6 范围', () => {
        it('应该正确预编译 IPv6 CIDR 范围', () => {
            const compiled = compileIpv6Range('2001:db8::/32');
            
            assert.ok('networkHigh' in compiled);
            assert.ok('networkLow' in compiled);
            assert.ok('maskHigh' in compiled);
            assert.ok('maskLow' in compiled);
            assert.equal(compiled.prefix, 32);
            assert.equal(compiled.cidr, '2001:db8::/32');
        });

        it('应该正确检查 IPv6 地址是否在预编译范围内', () => {
            const compiled = compileIpv6Range('fe80::/10');
            
            // 在范围内
            assert.equal(isIpv6InCompiledRange('fe80::1', compiled), true);
            assert.equal(isIpv6InCompiledRange('fe80::ffff:ffff:ffff:ffff', compiled), true);
            
            // 不在范围内
            assert.equal(isIpv6InCompiledRange('fec0::1', compiled), false);
            assert.equal(isIpv6InCompiledRange('2001:db8::1', compiled), false);
        });

        it('应该处理 /128 单个 IP 地址', () => {
            const compiled = compileIpv6Range('2001:db8::1/128');
            assert.equal(isIpv6InCompiledRange('2001:db8::1', compiled), true);
            assert.equal(isIpv6InCompiledRange('2001:db8::2', compiled), false);
        });

        it('应该正确处理大于64位的前缀', () => {
            const compiled = compileIpv6Range('2001:db8::/96');
            
            assert.equal(compiled.prefix, 96);
            assert.equal(compiled.maskHigh, BigInt('0xffffffffffffffff'));
            
            // 测试检查
            assert.equal(isIpv6InCompiledRange('2001:db8::1:0', compiled), true);
            assert.equal(isIpv6InCompiledRange('2001:db8::1:ffff', compiled), true);
        });

        it('应该抛出错误当 CIDR 前缀无效时', () => {
            assert.throws(() => compileIpv6Range('2001:db8::/129'), /Invalid IPv6 CIDR prefix/);
            assert.throws(() => compileIpv6Range('2001:db8::/-1'), /Invalid IPv6 CIDR prefix/);
        });

        it('应该正确处理批量预编译', () => {
            const cidrs = ['fe80::/10', 'fc00::/7', '2001:db8::/32'];
            const compiled = compileIpv6Ranges(cidrs);

            assert.equal(compiled.length, 3);
            assert.equal(compiled[0].cidr, 'fe80::/10');
            assert.equal(compiled[1].cidr, 'fc00::/7');
            assert.equal(compiled[2].cidr, '2001:db8::/32');
        });

        it('应该正确检查IP是否在任一预编译范围内', () => {
            const ranges = compileIpv6Ranges(['fe80::/10', 'fc00::/7', '2001:db8::/32']);

            assert.equal(isIpv6InAnyCompiledRange('fe80::1', ranges), true);
            assert.equal(isIpv6InAnyCompiledRange('fc00::1', ranges), true);
            assert.equal(isIpv6InAnyCompiledRange('2001:db8::1', ranges), true);
            assert.equal(isIpv6InAnyCompiledRange('2001:4860::8888', ranges), false);
        });
    });

});

