import { promises as dns } from 'node:dns';
import type { MockTracker } from 'node:test';

const publicHosts = new Set([
    'example.com',
    'github.com',
    'google.com',
    'npmjs.com',
    'stackoverflow.com',
    'www.google.com'
]);

/**
 * 在 DNS 调用边界提供固定记录，由传入的模拟管理器统一恢复
 * @param mock - 当前用例或测试套件的模拟管理器
 */
export function mockDnsResolution(mock: MockTracker): void {
    mock.method(dns, 'resolve4', async (hostname: string) => {
        if (publicHosts.has(hostname)) {
            return ['93.184.216.34'];
        }
        throw new Error('ENOTFOUND');
    });
    mock.method(dns, 'resolve6', async () => []);
    mock.method(dns, 'lookup', async (hostname: string) => {
        if (hostname === 'localhost') {
            return [{
                address: '127.0.0.1',
                family: 4
            }];
        }
        throw new Error('ENOTFOUND');
    });
}
