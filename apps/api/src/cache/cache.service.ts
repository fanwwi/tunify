import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { CACHE_PREFIX, CacheNamespace } from './cache.constants';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
  namespace: CacheNamespace;
}

export interface CacheAnalyticsSnapshot {
  totalCacheEntries: number;
  searchCacheHits: number;
  discoveryCacheHits: number;
  smartShuffleCacheHits: number;
  userCacheHits: number;
  videoMetaCacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  youtubeApiCallsSaved: number;
  deduplicatedRequests: number;
  redisConnectionStatus: 'connected' | 'in-memory-fallback';
  redisMemoryUsage: string;
  expiredCacheEntries: number;
  cacheEvictions: number;
  cacheErrors: number;
}

const FORBIDDEN_SECRET_PATTERNS = ['password', 'jwt', 'refresh_token', 'api_key', 'secret'];

@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private redisReady = false;
  private readonly memoryFallback = new Map<string, MemoryCacheEntry>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxMemoryEntries = 5000;

  // Live cache telemetry counters
  private stats = {
    searchCacheHits: 0,
    discoveryCacheHits: 0,
    smartShuffleCacheHits: 0,
    userCacheHits: 0,
    videoMetaCacheHits: 0,
    cacheMisses: 0,
    youtubeApiCallsSaved: 0,
    deduplicatedRequests: 0,
    expiredCacheEntries: 0,
    cacheEvictions: 0,
    cacheErrors: 0,
  };

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    const redisUrl = this.config.get<string>('REDIS_URL');
    if (!redisUrl) {
      this.logger.warn('REDIS_URL not configured — operating with in-memory cache fallback');
      return;
    }

    try {
      this.redis = new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        lazyConnect: true,
        retryStrategy: (times) => (times > 2 ? null : 500),
      });

      this.redis.on('error', () => {
        if (this.redisReady) {
          this.logger.warn('Redis connection lost — switching to in-memory cache fallback');
          this.stats.cacheErrors++;
        }
        this.redisReady = false;
      });

      this.redis.on('ready', () => {
        this.redisReady = true;
        this.logger.log('Connected to Redis shared cache');
      });

      await this.redis.connect();
      this.redisReady = true;
    } catch {
      this.redisReady = false;
      this.logger.warn('Redis unavailable — operating with in-memory cache fallback');
      try {
        this.redis?.disconnect();
      } catch {
        // ignore
      }
      this.redis = null;
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit().catch(() => {});
    }
  }

  isRedisConnected(): boolean {
    return this.redisReady && this.redis !== null;
  }

  private assertSafeKey(key: string) {
    const lower = key.toLowerCase();
    for (const forbidden of FORBIDDEN_SECRET_PATTERNS) {
      if (lower.includes(forbidden)) {
        throw new Error(`Refusing to cache sensitive key matching "${forbidden}"`);
      }
    }
  }

  private recordHit(namespace: CacheNamespace, apiCallsSaved = 0) {
    switch (namespace) {
      case 'search':
        this.stats.searchCacheHits++;
        break;
      case 'discovery':
        this.stats.discoveryCacheHits++;
        break;
      case 'smartShuffle':
        this.stats.smartShuffleCacheHits++;
        break;
      case 'user':
        this.stats.userCacheHits++;
        break;
      case 'videoMeta':
        this.stats.videoMetaCacheHits++;
        break;
      default:
        break;
    }
    if (apiCallsSaved > 0) {
      this.stats.youtubeApiCallsSaved += apiCallsSaved;
    }
  }

  recordYouTubeApiCallSaved(count = 1) {
    this.stats.youtubeApiCallsSaved += count;
  }

  recordDeduplicated(apiCallsSaved = 1) {
    this.stats.deduplicatedRequests++;
    if (apiCallsSaved > 0) {
      this.stats.youtubeApiCallsSaved += apiCallsSaved;
    }
  }

  async get<T>(
    key: string,
    options?: { namespace?: CacheNamespace; apiCallsSavedOnHit?: number },
  ): Promise<T | null> {
    if (this.redisReady && this.redis) {
      try {
        const raw = await this.redis.get(key);
        if (raw) {
          if (options?.namespace) {
            this.recordHit(options.namespace, options.apiCallsSavedOnHit ?? 0);
          }
          return JSON.parse(raw) as T;
        }
        return null;
      } catch {
        this.stats.cacheErrors++;
        // fall through to memory fallback
      }
    }

    const entry = this.memoryFallback.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryFallback.delete(key);
      this.stats.expiredCacheEntries++;
      return null;
    }
    if (options?.namespace) {
      this.recordHit(options.namespace, options.apiCallsSavedOnHit ?? 0);
    }
    return JSON.parse(entry.value) as T;
  }

  async set<T>(
    key: string,
    value: T,
    ttlSeconds = 300,
    namespace: CacheNamespace = 'system',
  ): Promise<void> {
    this.assertSafeKey(key);
    const serialized = JSON.stringify(value);
    const safeTtl = Math.max(5, Math.round(ttlSeconds));

    if (this.redisReady && this.redis) {
      try {
        await this.redis.set(key, serialized, 'EX', safeTtl);
        return;
      } catch {
        this.stats.cacheErrors++;
        // fall through to memory fallback
      }
    }

    if (this.memoryFallback.size >= this.maxMemoryEntries) {
      const oldestKey = this.memoryFallback.keys().next().value;
      if (oldestKey) {
        this.memoryFallback.delete(oldestKey);
        this.stats.cacheEvictions++;
      }
    }
    this.memoryFallback.set(key, {
      value: serialized,
      expiresAt: Date.now() + safeTtl * 1000,
      namespace,
    });
  }

  /**
   * Unified Cache-Aside with Stampede Protection & Request Deduplication:
   * 1. Returns cached value if fresh (records namespace hit + saved API calls).
   * 2. Coalesces simultaneous identical requests in-process into a single loader call.
   * 3. Uses a short Redis NX lock across distributed backend instances to prevent stampedes.
   */
  async getOrSet<T>(params: {
    key: string;
    namespace: CacheNamespace;
    ttlSeconds: number;
    loader: () => Promise<T>;
    shouldCache?: (value: T) => boolean;
    apiCallsSavedOnHit?: number;
  }): Promise<{ value: T; cached: boolean }> {
    const existing = await this.get<T>(params.key, {
      namespace: params.namespace,
      apiCallsSavedOnHit: params.apiCallsSavedOnHit,
    });
    if (existing !== null) {
      return { value: existing, cached: true };
    }

    // Single-flight deduplication for concurrent requests in the same backend instance
    const pending = this.inFlight.get(params.key) as Promise<T> | undefined;
    if (pending) {
      this.recordDeduplicated(params.apiCallsSavedOnHit ?? 0);
      const value = await pending;
      return { value, cached: true };
    }

    const run = (async () => {
      // Distributed stampede guard when Redis is active
      const lockKey = `${CACHE_PREFIX.LOCK}${params.key}`;
      let acquiredLock = false;
      if (this.redisReady && this.redis) {
        try {
          const locked = await this.redis.set(lockKey, '1', 'EX', 15, 'NX');
          acquiredLock = locked === 'OK';
          if (!acquiredLock) {
            // Another instance is currently refreshing this key — wait briefly and check cache
            await new Promise((r) => setTimeout(r, 180));
            const populated = await this.get<T>(params.key, {
              namespace: params.namespace,
              apiCallsSavedOnHit: params.apiCallsSavedOnHit,
            });
            if (populated !== null) {
              this.recordDeduplicated(params.apiCallsSavedOnHit ?? 0);
              return populated;
            }
          }
        } catch {
          this.stats.cacheErrors++;
        }
      }

      try {
        if (params.namespace !== 'system') {
          this.stats.cacheMisses++;
        }
        const loaded = await params.loader();
        const allowCache = params.shouldCache ? params.shouldCache(loaded) : loaded !== null && loaded !== undefined;
        if (allowCache) {
          await this.set(params.key, loaded, params.ttlSeconds, params.namespace);
        }
        return loaded;
      } finally {
        if (acquiredLock && this.redisReady && this.redis) {
          await this.redis.del(lockKey).catch(() => {});
        }
      }
    })().finally(() => {
      this.inFlight.delete(params.key);
    });

    this.inFlight.set(params.key, run);
    const value = await run;
    return { value, cached: false };
  }

  async del(key: string): Promise<void> {
    if (this.redisReady && this.redis) {
      try {
        await this.redis.del(key);
      } catch {
        this.stats.cacheErrors++;
      }
    }
    this.memoryFallback.delete(key);
  }

  /**
   * Non-blocking prefix invalidation using Redis SCAN (never blocking KEYS).
   */
  async delByPrefix(prefix: string): Promise<number> {
    let deleted = 0;
    if (this.redisReady && this.redis) {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await this.redis.scan(
            cursor,
            'MATCH',
            `${prefix}*`,
            'COUNT',
            200,
          );
          cursor = nextCursor;
          if (keys.length > 0) {
            deleted += await this.redis.del(...keys);
          }
        } while (cursor !== '0');
      } catch {
        this.stats.cacheErrors++;
      }
    }

    for (const key of Array.from(this.memoryFallback.keys())) {
      if (key.startsWith(prefix)) {
        this.memoryFallback.delete(key);
        deleted++;
      }
    }
    return deleted;
  }

  /**
   * Purges expired entries from in-memory fallback (Redis handles TTL expiry natively).
   */
  async clearExpired(): Promise<number> {
    const now = Date.now();
    let removed = 0;
    for (const [key, entry] of this.memoryFallback.entries()) {
      if (now > entry.expiresAt) {
        this.memoryFallback.delete(key);
        this.stats.expiredCacheEntries++;
        removed++;
      }
    }
    return removed;
  }

  /**
   * Simulates / handles Redis restart resilience verification in tests by clearing only volatile cache.
   */
  async flushMemoryForTest(): Promise<void> {
    this.memoryFallback.clear();
  }

  async getAnalytics(): Promise<CacheAnalyticsSnapshot> {
    let totalCacheEntries = this.memoryFallback.size;
    let redisMemoryUsage = `${(
      Array.from(this.memoryFallback.values()).reduce((sum, e) => sum + e.value.length * 2, 0) /
      (1024 * 1024)
    ).toFixed(2)} MB (in-memory)`;

    if (this.redisReady && this.redis) {
      try {
        totalCacheEntries = await this.redis.dbsize();
        const memInfo = await this.redis.info('memory');
        const usedMatch = memInfo.match(/used_memory_human:([^\r\n]+)/);
        const evictedMatch = memInfo.match(/evicted_keys:(\d+)/);
        const expiredMatch = memInfo.match(/expired_keys:(\d+)/);
        if (usedMatch?.[1]) {
          redisMemoryUsage = usedMatch[1].trim();
        }
        if (evictedMatch?.[1]) {
          this.stats.cacheEvictions = Math.max(
            this.stats.cacheEvictions,
            parseInt(evictedMatch[1], 10),
          );
        }
        if (expiredMatch?.[1]) {
          this.stats.expiredCacheEntries = Math.max(
            this.stats.expiredCacheEntries,
            parseInt(expiredMatch[1], 10),
          );
        }
      } catch {
        this.stats.cacheErrors++;
      }
    }

    const totalHits =
      this.stats.searchCacheHits +
      this.stats.discoveryCacheHits +
      this.stats.smartShuffleCacheHits +
      this.stats.userCacheHits +
      this.stats.videoMetaCacheHits;
    const totalLookups = totalHits + this.stats.cacheMisses;
    const cacheHitRate =
      totalLookups > 0 ? Number(((totalHits / totalLookups) * 100).toFixed(1)) : 0;

    return {
      totalCacheEntries,
      searchCacheHits: this.stats.searchCacheHits,
      discoveryCacheHits: this.stats.discoveryCacheHits,
      smartShuffleCacheHits: this.stats.smartShuffleCacheHits,
      userCacheHits: this.stats.userCacheHits,
      videoMetaCacheHits: this.stats.videoMetaCacheHits,
      cacheMisses: this.stats.cacheMisses,
      cacheHitRate,
      youtubeApiCallsSaved: this.stats.youtubeApiCallsSaved,
      deduplicatedRequests: this.stats.deduplicatedRequests,
      redisConnectionStatus: this.isRedisConnected() ? 'connected' : 'in-memory-fallback',
      redisMemoryUsage,
      expiredCacheEntries: this.stats.expiredCacheEntries,
      cacheEvictions: this.stats.cacheEvictions,
      cacheErrors: this.stats.cacheErrors,
    };
  }
}
