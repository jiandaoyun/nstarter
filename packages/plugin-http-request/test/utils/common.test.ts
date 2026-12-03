import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CommonUtils } from 'nstarter-http-request';

const { withTimeout, delay } = CommonUtils;

describe('utils/common', () => {
    it('withTimeout 应按时超时', async () => {
        try {
            await withTimeout(delay(50), 5, 'timeout');
            throw new Error('should timeout');
        } catch (error) {
            assert.equal((error as Error).message, 'timeout');
        }
    });

    it('withTimeout 应在 promise 成功时清理定时器', async () => {
        const result = await withTimeout(Promise.resolve('ok'), 100, 'timeout');
        assert.equal(result, 'ok');
    });
});

