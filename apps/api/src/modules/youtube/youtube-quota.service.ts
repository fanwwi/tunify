import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../../cache/cache.service';
import { CACHE_PREFIX } from '../../cache/cache.constants';
import { YouTubeMethodCostStats, YouTubeQuotaStatus } from './youtube.types';

export const YOUTUBE_METHOD_COSTS = {
  'search.list': 100,
  'search.list(playlist)': 100,
  'videos.list': 1,
  'videos.list(mostPopular)': 1,
  'channels.list': 1,
} as const;

export type YouTubeApiMethod = keyof typeof YOUTUBE_METHOD_COSTS;

interface DailyQuotaRecord {
  unitsUsed: number;
  searchQueriesUsed: number;
  requestsToday: number;
  cacheHitsToday: number;
  cacheMissesToday: number;
  deduplicatedToday: number;
  errors429Today: number;
  quotaExhaustedToday: boolean;
  last429At: string | null;
  methodBreakdown: Record<string, YouTubeMethodCostStats>;
}

@Injectable()
export class YouTubeQuotaService {
  private readonly logger = new Logger(YouTubeQuotaService.name);
  private readonly dailyLimit: number;
  private readonly softLimit: number;
  private readonly maxSearchQueriesPerDay: number;
  private mutationQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly config: ConfigService,
    private readonly cache: CacheService,
  ) {
    this.dailyLimit = Math.max(
      1000,
      parseInt(this.config.get<string>('YOUTUBE_DAILY_QUOTA_LIMIT', '10000'), 10) || 10000,
    );
    // Safe soft ceiling well below Google's 10,000 unit daily limit
    this.softLimit = Math.min(
      this.dailyLimit,
      Math.max(
        500,
        parseInt(this.config.get<string>('YOUTUBE_QUOTA_SOFT_LIMIT', '8000'), 10) || 8000,
      ),
    );
    // Dedicated daily cap for expensive search.list (100 units each): default 60/day = 6,000 units max
    this.maxSearchQueriesPerDay = Math.max(
      5,
      parseInt(this.config.get<string>('YOUTUBE_MAX_SEARCH_QUERIES_PER_DAY', '60'), 10) || 60,
    );
  }

  isConfigured(): boolean {
    const key = this.config.get<string>('YOUTUBE_API_KEY', '').trim();
    return key.length > 10;
  }

  private getDateKey(): string {
    // YouTube Data API v3 daily quota resets at 00:00 Pacific Time
    const now = new Date();
    const pt = new Date(now.getTime() - 8 * 60 * 60 * 1000);
    return pt.toISOString().slice(0, 10);
  }

  private getCacheKey(): string {
    return `${CACHE_PREFIX.QUOTA}${this.getDateKey()}`;
  }

  private async readRecord(): Promise<DailyQuotaRecord> {
    const existing = await this.cache.get<DailyQuotaRecord>(this.getCacheKey());
    return (
      existing || {
        unitsUsed: 0,
        searchQueriesUsed: 0,
        requestsToday: 0,
        cacheHitsToday: 0,
        cacheMissesToday: 0,
        deduplicatedToday: 0,
        errors429Today: 0,
        quotaExhaustedToday: false,
        last429At: null,
        methodBreakdown: {},
      }
    );
  }

  private async writeRecord(record: DailyQuotaRecord): Promise<void> {
    await this.cache.set(this.getCacheKey(), record, 36 * 60 * 60);
  }

  async canExecute(method: YouTubeApiMethod): Promise<{ allowed: boolean; reason?: string }> {
    const rec = await this.readRecord();
    const cost = YOUTUBE_METHOD_COSTS[method];

    if (rec.quotaExhaustedToday) {
      return {
        allowed: false,
        reason: 'YouTube API daily quota was exhausted earlier today (circuit breaker active).',
      };
    }

    const isSearch = method === 'search.list' || method === 'search.list(playlist)';
    if (isSearch && rec.searchQueriesUsed >= this.maxSearchQueriesPerDay) {
      return {
        allowed: false,
        reason: `Daily safe search.list limit reached (${rec.searchQueriesUsed}/${this.maxSearchQueriesPerDay}).`,
      };
    }

    // Search uses strict soft limit (8000); 1-unit metadata/popular calls allowed up to dailyLimit - 200
    const ceiling = isSearch ? this.softLimit : Math.max(this.softLimit, this.dailyLimit - 200);
    if (rec.unitsUsed + cost > ceiling) {
      return {
        allowed: false,
        reason: `Safe daily YouTube API quota ceiling reached (${rec.unitsUsed}/${ceiling} units).`,
      };
    }

    return { allowed: true };
  }

  private mutateRecord<T>(fn: (rec: DailyQuotaRecord) => T | Promise<T>): Promise<T> {
    const run = this.mutationQueue.then(async () => {
      const rec = await this.readRecord();
      const result = await fn(rec);
      await this.writeRecord(rec);
      return result;
    });
    this.mutationQueue = run.catch(() => {});
    return run;
  }

  async recordSpend(method: YouTubeApiMethod, contextLabel?: string): Promise<void> {
    const cost = YOUTUBE_METHOD_COSTS[method];
    await this.mutateRecord((rec) => {
      rec.unitsUsed += cost;
      rec.requestsToday += 1;
      rec.cacheMissesToday += 1;
      if (method === 'search.list' || method === 'search.list(playlist)') {
        rec.searchQueriesUsed += 1;
      }
      const existing = rec.methodBreakdown[method] || { calls: 0, units: 0 };
      rec.methodBreakdown[method] = {
        calls: existing.calls + 1,
        units: existing.units + cost,
      };
      this.logger.log(
        `[YouTubeQuota] method=${method} cost=${cost} units=${rec.unitsUsed}/${this.dailyLimit} searches=${rec.searchQueriesUsed}/${this.maxSearchQueriesPerDay}${contextLabel ? ` ctx="${contextLabel}"` : ''}`,
      );
      if (rec.unitsUsed >= this.softLimit) {
        this.logger.warn(
          `[YouTubeQuota] Safe soft limit reached (${rec.unitsUsed}/${this.softLimit}) — pausing new search.list calls.`,
        );
      }
    });
  }

  /**
   * Circuit breaker for HTTP 429 or 403 quotaExceeded:
   * Immediately halts further search.list calls for the rest of the quota day (zero retries).
   */
  async recordQuotaExceededError(status: number, method: YouTubeApiMethod): Promise<void> {
    await this.mutateRecord((rec) => {
      rec.errors429Today += 1;
      rec.quotaExhaustedToday = true;
      rec.last429At = new Date().toISOString();
      this.logger.error(
        `[YouTubeQuota] QUOTA_EXCEEDED (HTTP ${status}) on ${method}. Halting new YouTube API calls until daily reset. Total 429/quota errors today: ${rec.errors429Today}`,
      );
    });
  }

  async recordCacheHit(): Promise<void> {
    await this.mutateRecord((rec) => {
      rec.cacheHitsToday += 1;
    });
  }

  async recordDeduplicated(): Promise<void> {
    await this.mutateRecord((rec) => {
      rec.deduplicatedToday += 1;
    });
  }

  async getStatus(): Promise<YouTubeQuotaStatus> {
    const rec = await this.readRecord();
    const totalLookups = rec.cacheHitsToday + rec.cacheMissesToday;
    const cacheHitRate =
      totalLookups > 0 ? Number(((rec.cacheHitsToday / totalLookups) * 100).toFixed(1)) : 0;

    return {
      configured: this.isConfigured(),
      dateKey: this.getDateKey(),
      unitsUsed: rec.unitsUsed,
      dailyLimit: this.dailyLimit,
      softLimit: this.softLimit,
      remainingUnits: rec.quotaExhaustedToday
        ? 0
        : Math.max(0, this.dailyLimit - rec.unitsUsed),
      softLimitReached: rec.unitsUsed >= this.softLimit || rec.quotaExhaustedToday,
      searchQueriesUsed: rec.searchQueriesUsed,
      searchQueriesLimit: this.maxSearchQueriesPerDay,
      searchQueriesRemaining: rec.quotaExhaustedToday
        ? 0
        : Math.max(0, this.maxSearchQueriesPerDay - rec.searchQueriesUsed),
      searchLimitReached:
        rec.searchQueriesUsed >= this.maxSearchQueriesPerDay || rec.quotaExhaustedToday,
      quotaExhaustedToday: rec.quotaExhaustedToday,
      requestsToday: rec.requestsToday,
      cacheHitsToday: rec.cacheHitsToday,
      cacheMissesToday: rec.cacheMissesToday,
      cacheHitRate,
      deduplicatedToday: rec.deduplicatedToday,
      errors429Today: rec.errors429Today,
      methodBreakdown: rec.methodBreakdown,
      last429At: rec.last429At,
      quotaResetNote:
        'Google YouTube Data API v3 daily quota resets at midnight Pacific Time (00:00 PT).',
    };
  }
}
