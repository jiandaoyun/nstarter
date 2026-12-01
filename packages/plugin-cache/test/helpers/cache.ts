import { AbstractCacheManager, cacheEvict, cacheGet, cacheKey, cachePut, type ICacheOptions } from 'nstarter-cache';

export class MemoryCache extends AbstractCacheManager<unknown, string | null> {
    public readonly store = new Map<string | null, unknown>();

    public async _getCache(key: string | null, options?: ICacheOptions) {
        return this.store.get(options?.key ?? key);
    }

    public async _putCache(key: string | null, value: unknown, options?: ICacheOptions) {
        this.store.set(options?.key ?? key, value);
    }

    public async _evictCache(key: string | null, options?: ICacheOptions) {
        this.store.delete(options?.key ?? key);
    }
}

export function createCacheService(cache: AbstractCacheManager<unknown, string | null>) {
    let current: unknown = 0;
    let reads = 0;

    class CacheService {
        public get reads() {
            return reads;
        }

        @cacheGet(cache)
        public async getData(@cacheKey _key: string) {
            reads++;
            return current;
        }

        @cachePut(cache)
        public async updateData(@cacheKey _key: string, value: unknown) {
            current = value;
            return value;
        }

        @cacheEvict(cache)
        public async clearData(@cacheKey _key: string) {
            current = 0;
            return current;
        }
    }

    return new CacheService();
}
