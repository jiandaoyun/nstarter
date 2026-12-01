import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import NsUtils from 'nstarter-utils';

describe('string utils', () => {
    it('words', async () => {
        assert.deepStrictEqual(NsUtils.words('fred, barney, & pebbles'), ['fred', 'barney', 'pebbles']);
        assert.deepStrictEqual(NsUtils.words('fred, barney, & pebbles', /[^, ]+/g), ['fred', 'barney', '&', 'pebbles']);
    });
    it('snakeCase', async () => {
        assert.strictEqual(NsUtils.snakeCase('Foo Bar'), 'foo_bar');
        assert.strictEqual(NsUtils.snakeCase('fooBar'), 'foo_bar');
        assert.strictEqual(NsUtils.snakeCase('--FOO-BAR--'), 'foo_bar');
    });
});
