import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createCacheService, MemoryCache } from './helpers/cache.js';

describe('Cache values', () => {
    const key = 'test';
    let cache: MemoryCache;
    let service: ReturnType<typeof createCacheService>;

    beforeEach(() => {
        cache = new MemoryCache();
        service = createCacheService(cache);
    });

    it('does not overwrite a cached value with undefined', async () => {
        cache.store.set(key, 0);

        assert.equal(await service.updateData(key, undefined), undefined);
        assert.equal(cache.store.get(key), 0);
        assert.equal(await service.getData(key), 0);
    });

    it('does not cache undefined returned on a miss', async () => {
        await service.updateData(key, undefined);

        assert.equal(await service.getData(key), undefined);
        assert.equal(service.reads, 1);
        assert.equal(cache.store.has(key), false);
    });

    for (const value of [null, 0, NaN, Infinity, '', false]) {
        it(`caches ${ value === '' ? 'an empty string' : String(value) }`, async () => {
            assert.equal(await service.updateData(key, value), value);
            assert.equal(cache.store.get(key), value);
            assert.equal(await service.getData(key), value);
            assert.equal(service.reads, 0);
        });
    }
});
