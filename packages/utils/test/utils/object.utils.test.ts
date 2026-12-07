/**
 * Copyright (c) 2015-2023, FineX, All Rights Reserved.
 * @author Henry.Zeng
 * @date 2023/4/6
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import NsUtils from 'nstarter-utils';

describe('object utils', () => {
    it('defaults', () => {
        const desObj = {
            a: 1,
            b: 2
        };
        const defaults1 = NsUtils.defaults(desObj, { b:3, c: 4 });
        assert.deepStrictEqual(desObj, defaults1);
        assert.deepStrictEqual(desObj, { a: 1, b: 2, c: 4 });

        const defaults2 = NsUtils.defaults(null, { a:1 });
        assert.deepStrictEqual(defaults2, { a: 1 });

        const defaults3 = NsUtils.defaults({ a:1 }, null);
        assert.deepStrictEqual(defaults3, { a: 1 });

        const defaults4 = NsUtils.defaults(null, null);
        assert.deepStrictEqual(defaults4, {});
    });

    it('set', () => {
        const value = { a: 1, b: { c: 2 } };
        const res1 = NsUtils.set(value, 'd', 3);
        assert.deepStrictEqual(res1, value);
        assert.deepStrictEqual(res1, { a: 1, b: { c: 2 }, d: 3});

        const res2 = NsUtils.set({ a: 1 }, ['e'], 4);
        assert.deepStrictEqual(res2, { a: 1, e: 4 });

        const res3 = NsUtils.set({ a: 1 }, ['f', 'g'], 5);
        assert.deepStrictEqual(res3, { a: 1, f: { g: 5 } });

        const res4 = NsUtils.set({ a: 1, b: { c: 2 } }, ['b'], 6);
        assert.deepStrictEqual(res4, { a: 1, b: 6});

        const res5 = NsUtils.set({ a: 1, f: { g: 5 } }, ['f', 'h'], 7);
        assert.deepStrictEqual(res5, { a: 1, f: { g: 5, h: 7 } });

        const res6 = NsUtils.set({ a: 1, f: [1, 2, 3] }, ['f', 'h'], 7);
        const f = [1, 2, 3];
        // @ts-ignore
        f['h'] = 7;
        assert.deepStrictEqual(res6, { a: 1, f });
    });
});
