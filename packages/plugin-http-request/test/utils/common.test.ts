import assert from 'node:assert/strict';
import { it } from 'node:test';
import { CommonUtils } from 'nstarter-http-request';

it('timeout: reject when the deadline precedes completion', async (t) => {
    t.mock.timers.enable({
        apis: ['setTimeout']
    });
    const operation = CommonUtils.delay(50);
    const failure = assert.rejects(CommonUtils.withTimeout(operation, 5, 'timeout'), /^Error: timeout$/);
    t.mock.timers.tick(5);
    await failure;
    t.mock.timers.tick(45);
    await operation;
});

it('timeout: return the result of a completed operation', async () => {
    assert.equal(await CommonUtils.withTimeout(Promise.resolve('ok'), 100), 'ok');
});
