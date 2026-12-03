import assert from 'node:assert/strict';
import { once } from 'node:events';
import { beforeEach, describe, it } from 'node:test';
import { CacheEvents } from 'nstarter-cache';
import { createCacheService, MemoryCache } from './helpers/cache.js';

describe('Cache storage errors', () => {
    const key = 'test';
    let cache: MemoryCache;
    let service: ReturnType<typeof createCacheService>;

    beforeEach(() => {
        cache = new MemoryCache();
        service = createCacheService(cache);
    });

    it('falls back to fresh data when reading the cache fails', async (t) => {
        t.mock.method(cache, '_getCache', async () => {
            throw new Error('get cache error');
        });
        const error = once(cache, CacheEvents.error);

        assert.equal(await service.getData(key), 0);
        assert.equal(service.reads, 1);
        await error;
    });

    it('returns updated data when writing the cache fails', async (t) => {
        t.mock.method(cache, '_putCache', async () => {
            throw new Error('put cache error');
        }, { times: 1 });
        const error = once(cache, CacheEvents.error);

        assert.equal(await service.updateData(key, 3), 3);
        await error;
        assert.equal(cache.store.has(key), false);
        assert.equal(await service.getData(key), 3);
    });

    it('returns the service result when evicting the cache fails', async (t) => {
        await service.updateData(key, 3);
        t.mock.method(cache, '_evictCache', async () => {
            throw new Error('evict cache error');
        });
        const error = once(cache, CacheEvents.error);

        assert.equal(await service.clearData(key), 0);
        await error;
        assert.equal(await service.getData(key), 3);
    });
});
