import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cacheEvict, cacheGet, cachePut } from 'nstarter-cache';
import { MemoryCache } from './helpers/cache.js';

describe('Missing cache key', () => {
    const cache = new MemoryCache();
    const missingKey = /cache key arguments is not defined/;

    class InvalidService {
        @cacheGet(cache)
        public async getData() {}

        @cachePut(cache)
        public async updateData(value: number) {
            return value;
        }

        @cacheEvict(cache)
        public async clearData() {}
    }

    const service = new InvalidService();

    it('rejects reads', async () => {
        await assert.rejects(service.getData(), missingKey);
    });

    it('rejects writes', async () => {
        await assert.rejects(service.updateData(3), missingKey);
    });

    it('rejects evictions', async () => {
        await assert.rejects(service.clearData(), missingKey);
    });
});
