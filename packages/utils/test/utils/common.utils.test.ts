import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NsUtils from 'nstarter-utils';

describe('common utils', () => {
    it('randomString', async () => {
        assert.strictEqual(typeof NsUtils.randomString(8), 'string');
        assert.strictEqual(typeof NsUtils.randomString(8, '我能吞下玻璃而不伤身体'), 'string');
        assert.strictEqual(typeof NsUtils.randomString(8, '🚀🚁🛶'), 'string');
    });

    it('isString', async () => {
        assert.strictEqual(NsUtils.isString(''), true);
        assert.strictEqual(NsUtils.isString(1), false);
        assert.strictEqual(NsUtils.isString(null), false);
    });
    const noop = function noop() {

    };
    it('isObjectLike', async () => {
        assert.strictEqual(NsUtils.isObjectLike(''), false);
        assert.strictEqual(NsUtils.isObjectLike(1), false);
        assert.strictEqual(NsUtils.isObjectLike(null), false);
        assert.strictEqual(NsUtils.isObjectLike({}), true);
        assert.strictEqual(NsUtils.isObjectLike(new Set()), true);
        assert.strictEqual(NsUtils.isObjectLike(noop), false);
        assert.strictEqual(NsUtils.isObjectLike([1, 2, 3]), true);
    });

    it('isObject', async () => {
        assert.strictEqual(NsUtils.isObject(''), false);
        assert.strictEqual(NsUtils.isObject(1), false);
        assert.strictEqual(NsUtils.isObject(null), false);
        assert.strictEqual(NsUtils.isObject({}), true);
        assert.strictEqual(NsUtils.isObject(new Set()), true);
        assert.strictEqual(NsUtils.isObject(noop), true);
        assert.strictEqual(NsUtils.isObject([1, 2, 3]), true);
    });

    it('isNumber', async () => {
        assert.strictEqual(NsUtils.isNumber(''), false);
        assert.strictEqual(NsUtils.isNumber(1), true);
        assert.strictEqual(NsUtils.isNumber('1'), false);
        assert.strictEqual(NsUtils.isNumber({}), false);
        assert.strictEqual(NsUtils.isNumber(Number(12)), true);
        assert.strictEqual(NsUtils.isNumber(new Number(12)), true);
    });

    it('isPlainObject', async () => {
        assert.strictEqual(NsUtils.isPlainObject({}), true);
        assert.strictEqual(NsUtils.isPlainObject([1, 2, 3]), false);
        assert.strictEqual(NsUtils.isPlainObject(noop), false);
        assert.strictEqual(NsUtils.isPlainObject(new Set()), false);
        assert.strictEqual(NsUtils.isPlainObject('12'), false);
        assert.strictEqual(NsUtils.isPlainObject(Number(12)), false);
        assert.strictEqual(NsUtils.isPlainObject(new Number(12)), false);
        assert.strictEqual(NsUtils.isPlainObject(Object.create(null)), true);
    });

    it('isMobileUA', () => {
        assert.strictEqual(NsUtils.isMobileUA('Android'), true);
        assert.strictEqual(NsUtils.isMobileUA('Mac OS'), false);
        assert.strictEqual(NsUtils.isMobileUA('Fuchsia'), false);
        assert.strictEqual(NsUtils.isMobileUA('Mozilla/5.0 (Phone; OpenHarmony 5.0)'), true);
        // @ts-ignore 错误类型检查
        assert.strictEqual(NsUtils.isMobileUA(null), false);
        // @ts-ignore 错误类型检查
        assert.strictEqual(NsUtils.isMobileUA(undefined), false);
    });
});
