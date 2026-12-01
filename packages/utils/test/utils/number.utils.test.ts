import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NsUtils from 'nstarter-utils';

describe('number utils', () => {
    it('isSafeInteger', async () => {
        assert.strictEqual(NsUtils.isSafeInteger(5), true);
        // @ts-ignore
        assert.strictEqual(NsUtils.isSafeInteger('5'), false);
        assert.strictEqual(NsUtils.isSafeInteger(Number.MIN_VALUE), false);
        assert.strictEqual(NsUtils.isSafeInteger(Infinity), false);
    });
});
