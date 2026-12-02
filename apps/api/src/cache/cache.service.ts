import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
}

@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private redisReady = false;
  private readonly memoryFallback = new Map<string, MemoryCacheEntry>();

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    const redisUrl = this.config.get<string>('REDIS_URL');
    if (!redisUrl) {
      this.logger.warn('REDIS_URL not configured — using in-memory cache fallback');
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
        }
        this.redisReady = false;
      });

      this.redis.on('ready', () => {
        this.redisReady = true;
        this.logger.log('Connected to Redis cache');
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

  async get<T>(key: string): Promise<T | null> {
    if (this.redisReady && this.redis) {
      try {
        const raw = await this.redis.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        // fallback below
      }
    }

    const entry = this.memoryFallback.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryFallback.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds = 120): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.redisReady && this.redis) {
      try {
        await this.redis.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch {
        // fallback below
      }
    }

    if (this.memoryFallback.size > 2000) {
      const oldestKey = this.memoryFallback.keys().next().value;
      if (oldestKey) this.memoryFallback.delete(oldestKey);
    }
    this.memoryFallback.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    if (this.redisReady && this.redis) {
      try {
        await this.redis.del(key);
      } catch {
        // ignore
      }
    }
    this.memoryFallback.delete(key);
  }

  async delByPrefix(prefix: string): Promise<void> {
    if (this.redisReady && this.redis) {
      try {
        const keys = await this.redis.keys(`${prefix}*`);
        if (keys.length > 0) await this.redis.del(...keys);
      } catch {
        // ignore
      }
    }
    for (const key of this.memoryFallback.keys()) {
      if (key.startsWith(prefix)) {
        this.memoryFallback.delete(key);
      }
    }
  }
}
