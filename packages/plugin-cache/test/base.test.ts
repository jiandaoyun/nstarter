import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { beforeEach, describe, it } from 'node:test';
import { AbstractCacheManager, CacheEvents, cacheEvict, cacheGet, cacheKey, cachePut } from 'nstarter-cache';
import { createCacheService, MemoryCache } from './helpers/cache.js';

describe('Cache operations', () => {
    const key = 'test';
    let cache: MemoryCache;
    let service: ReturnType<typeof createCacheService>;

    beforeEach(() => {
        cache = new MemoryCache();
        service = createCacheService(cache);
    });

    it('loads and stores the value on a miss', async (t) => {
        const onMiss = t.mock.fn();
        cache.addListener(CacheEvents.miss, onMiss);

        assert.equal(await service.getData(key), 0);
        assert.equal(service.reads, 1);
        assert.equal(cache.store.get(key), 0);
        assert.equal(onMiss.mock.callCount(), 1);
    });

    it('returns a cached value without calling the service on a hit', async (t) => {
        const onHit = t.mock.fn();
        cache.addListener(CacheEvents.hit, onHit);
        cache.store.set(key, 5);

        assert.equal(await service.getData(key), 5);
        assert.equal(service.reads, 0);
        assert.equal(onHit.mock.callCount(), 1);
    });

    it('replaces an existing value', async () => {
        cache.store.set(key, 1);

        assert.equal(await service.updateData(key, 3), 3);
        assert.equal(cache.store.get(key), 3);
        assert.equal(await service.getData(key), 3);
    });

    it('evicts the value and loads fresh data on the next read', async () => {
        cache.store.set(key, 3);

        assert.equal(await service.clearData(key), 0);
        assert.equal(cache.store.has(key), false);
        assert.equal(await service.getData(key), 0);
    });

    it('forwards a fixed key and TTL without @cacheKey', async (t) => {
        const options = {
            key: 'fixed',
            ttl: 60
        };
        const read = t.mock.method(cache, 'getCache');
        const write = t.mock.method(cache, 'putCache');
        const evict = t.mock.method(cache, 'evictCache');

        class FixedKeyService {
            @cacheGet(cache, options)
            public async getData() {
                return 0;
            }

            @cachePut(cache, options)
            public async updateData(value: number) {
                return value;
            }

            @cacheEvict(cache, options)
            public async clearData() {}
        }

        const fixed = new FixedKeyService();
        await fixed.updateData(7);
        assert.equal(await fixed.getData(), 7);
        await fixed.clearData();

        assert.equal(cache.store.has(options.key), false);
        assert.deepEqual(write.mock.calls.map((call) => call.arguments), [[null, 7, options]]);
        assert.deepEqual(read.mock.calls.map((call) => call.arguments), [[null, options]]);
        assert.deepEqual(evict.mock.calls.map((call) => call.arguments), [[null, options]]);
    });
});

it('shares the cache manager and decorators between import and require', () => {
    const require = createRequire(import.meta.url);
    const cjs: typeof import('nstarter-cache') = require('nstarter-cache');

    assert.equal(cjs.AbstractCacheManager, AbstractCacheManager);
    assert.equal(cjs.CacheEvents, CacheEvents);
    assert.equal(cjs.cacheGet, cacheGet);
    assert.equal(cjs.cachePut, cachePut);
    assert.equal(cjs.cacheEvict, cacheEvict);
    assert.equal(cjs.cacheKey, cacheKey);
});
