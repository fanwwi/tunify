import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../../cache/cache.service';
import { YouTubeQuotaStatus } from './youtube.types';

interface DailyQuotaRecord {
  unitsUsed: number;
  requestsToday: number;
  cacheHitsToday: number;
  deduplicatedToday: number;
}

@Injectable()
export class YouTubeQuotaService {
  private readonly logger = new Logger(YouTubeQuotaService.name);
  private readonly dailyLimit: number;
  private readonly softLimit: number;

  constructor(
    private readonly config: ConfigService,
    private readonly cache: CacheService,
  ) {
    this.dailyLimit = Math.max(
      1000,
      parseInt(this.config.get<string>('YOUTUBE_DAILY_QUOTA_LIMIT', '10000'), 10) || 10000,
    );
    this.softLimit = Math.min(
      this.dailyLimit,
      Math.max(
        500,
        parseInt(this.config.get<string>('YOUTUBE_QUOTA_SOFT_LIMIT', '9000'), 10) || 9000,
      ),
    );
  }

  isConfigured(): boolean {
    const key = this.config.get<string>('YOUTUBE_API_KEY', '').trim();
    return key.length > 10;
  }

  private getDateKey(): string {
    // YouTube API quota resets at midnight Pacific Time (UTC-8/UTC-7)
    const now = new Date();
    const pt = new Date(now.getTime() - 8 * 60 * 60 * 1000);
    return pt.toISOString().slice(0, 10);
  }

  private getCacheKey(): string {
    return `yt:quota:${this.getDateKey()}`;
  }

  private async readRecord(): Promise<DailyQuotaRecord> {
    const existing = await this.cache.get<DailyQuotaRecord>(this.getCacheKey());
    return (
      existing || {
        unitsUsed: 0,
        requestsToday: 0,
        cacheHitsToday: 0,
        deduplicatedToday: 0,
      }
    );
  }

  private async writeRecord(record: DailyQuotaRecord): Promise<void> {
    // Persist for 36 hours so daily metrics survive seamlessly
    await this.cache.set(this.getCacheKey(), record, 36 * 60 * 60);
  }

  async canSpend(cost: number, allowAboveSoftLimit = false): Promise<boolean> {
    const rec = await this.readRecord();
    const ceiling = allowAboveSoftLimit ? this.dailyLimit : this.softLimit;
    return rec.unitsUsed + cost <= ceiling;
  }

  async recordSpend(cost: number, endpoint: string): Promise<void> {
    const rec = await this.readRecord();
    rec.unitsUsed += cost;
    rec.requestsToday += 1;
    await this.writeRecord(rec);
    if (rec.unitsUsed >= this.softLimit) {
      this.logger.warn(
        `YouTube API daily soft quota reached (${rec.unitsUsed}/${this.dailyLimit}) after ${endpoint}`,
      );
    }
  }

  async recordCacheHit(): Promise<void> {
    const rec = await this.readRecord();
    rec.cacheHitsToday += 1;
    await this.writeRecord(rec);
  }

  async recordDeduplicated(): Promise<void> {
    const rec = await this.readRecord();
    rec.deduplicatedToday += 1;
    await this.writeRecord(rec);
  }

  async getStatus(): Promise<YouTubeQuotaStatus> {
    const rec = await this.readRecord();
    return {
      configured: this.isConfigured(),
      dateKey: this.getDateKey(),
      unitsUsed: rec.unitsUsed,
      dailyLimit: this.dailyLimit,
      softLimit: this.softLimit,
      remainingUnits: Math.max(0, this.dailyLimit - rec.unitsUsed),
      softLimitReached: rec.unitsUsed >= this.softLimit,
      requestsToday: rec.requestsToday,
      cacheHitsToday: rec.cacheHitsToday,
      deduplicatedToday: rec.deduplicatedToday,
    };
  }
}
