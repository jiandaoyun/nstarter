import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NsUtils from 'nstarter-utils';

describe('array utils', () => {
    it('last', async () => {
        assert.strictEqual(NsUtils.last([1, 2, 3]), 3);
        assert.strictEqual(NsUtils.last([]), undefined);
        assert.strictEqual(NsUtils.last(), undefined);
    });

    it('head', async () => {
        assert.strictEqual(NsUtils.head([1, 2, 3]), 1);
        assert.strictEqual(NsUtils.head([]), undefined);
        assert.strictEqual(NsUtils.head(), undefined);
    });

    it('shift', async () => {
        const array = [1, 2, 3];
        assert.strictEqual(NsUtils.shift(array), 1);
        assert.deepStrictEqual(array, [2, 3]);
        assert.strictEqual(NsUtils.shift([]), undefined);
        assert.strictEqual(NsUtils.shift(), undefined);
    });

    it('arrayEach', async () => {
        const eachArray: number[] = [];
        const array = await NsUtils.arrayEach(
            [1, 2, 3],
            async (value) => {
                await NsUtils.sleep(value * 10);
                eachArray.push(value);
                return value !== 2;
            }
        );
        assert.deepStrictEqual(array, [1, 2, 3]);
        assert.deepStrictEqual(eachArray, [1, 2]);
    });

    it('arrayFilter', () => {
        const arr: number[] = [1, 2, 3];
        const array = NsUtils.arrayFilter(
            arr,
            (value) => {
                return value !== 2;
            }
        );
        assert.deepStrictEqual(array, [1, 3]);
    });

    it('arrayIncludes', () => {
        const arr: number[] = [1, 2, 3];
        const hasValue = NsUtils.arrayIncludes(arr, 2);
        const hasValue2 = NsUtils.arrayIncludes(arr, 4);
        assert.strictEqual(hasValue, true);
        assert.strictEqual(hasValue2, false);
    });

    it('arrayMap', () => {
        const arr: number[] = [1, 2, 3];
        const vals1 = NsUtils.arrayMap(arr, (value => { return value * 2 }));
        const vals2 = NsUtils.arrayMap(arr, (value => { return 'a' + value }));
        assert.deepStrictEqual(vals1, [2, 4, 6]);
        assert.deepStrictEqual(vals2, ['a1', 'a2', 'a3']);
    });
});
