import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { camelCase, lowerFirst, upperFirst } from '../../src/utils.js';

describe('utils', () => {
    it('lowerFirst', async() => {
        assert.equal(lowerFirst('Fred'), 'fred');
        assert.equal(lowerFirst('FRED'), 'fRED');
    });

    it('upperFirst', async() => {
        assert.equal(upperFirst('fred'), 'Fred');
        assert.equal(upperFirst('FRED'), 'FRED');
    });

    it('camelCase', async () => {
        assert.equal(camelCase('Foo Bar'), 'fooBar');
        assert.equal(camelCase('--foo-bar--'), 'fooBar');
        assert.equal(camelCase('__FOO_BAR__'), 'fooBar');
        assert.equal(camelCase('The_quick_brown foxJumps_0ver-The-lazyDog'), 'theQuickBrownFoxJumps0VerTheLazyDog');
    });
});
