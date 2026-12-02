import { Injectable } from '@nestjs/common';
import { CacheService } from './cache.service';
import { CACHE_PREFIX, UserCacheKeys } from './cache.constants';

@Injectable()
export class CacheInvalidatorService {
  constructor(private readonly cache: CacheService) {}

  async onFavoriteChanged(userId: string) {
    await Promise.all([
      this.cache.del(UserCacheKeys.favoriteIds(userId)),
      this.cache.delByPrefix(UserCacheKeys.favoriteSongsPrefix(userId)),
      this.cache.del(UserCacheKeys.libraryOverview(userId)),
      this.cache.del(UserCacheKeys.tasteProfile(userId)),
      this.cache.delByPrefix(UserCacheKeys.smartShufflePrefix(userId)),
    ]);
  }

  async onPlaylistListChanged(userId: string, playlistId?: string) {
    const tasks: Array<Promise<unknown>> = [
      this.cache.del(UserCacheKeys.libraryOverview(userId)),
      this.cache.delByPrefix(UserCacheKeys.smartShufflePrefix(userId)),
    ];
    if (playlistId) {
      tasks.push(this.cache.delByPrefix(UserCacheKeys.playlistDetailPrefix(playlistId)));
    }
    await Promise.all(tasks);
  }

  async onPlaylistItemsChanged(playlistId: string, actorUserId?: string) {
    const tasks: Array<Promise<unknown>> = [
      this.cache.delByPrefix(UserCacheKeys.playlistDetailPrefix(playlistId)),
    ];
    if (actorUserId) {
      tasks.push(
        this.cache.del(UserCacheKeys.libraryOverview(actorUserId)),
        this.cache.del(UserCacheKeys.tasteProfile(actorUserId)),
        this.cache.delByPrefix(UserCacheKeys.smartShufflePrefix(actorUserId)),
      );
    }
    await Promise.all(tasks);
  }

  async onPlaybackRecorded(userId: string, meaningfulForTaste: boolean) {
    const tasks: Array<Promise<unknown>> = [
      this.cache.delByPrefix(UserCacheKeys.recentlyPlayedPrefix(userId)),
      this.cache.del(UserCacheKeys.libraryOverview(userId)),
    ];
    if (meaningfulForTaste) {
      tasks.push(
        this.cache.del(UserCacheKeys.tasteProfile(userId)),
        this.cache.delByPrefix(UserCacheKeys.smartShufflePrefix(userId)),
      );
    }
    await Promise.all(tasks);
  }

  async onPreferencesChanged(userId: string) {
    await Promise.all([
      this.cache.del(UserCacheKeys.preferences(userId)),
      this.cache.del(UserCacheKeys.tasteProfile(userId)),
      this.cache.delByPrefix(UserCacheKeys.smartShufflePrefix(userId)),
    ]);
  }

  async onSearchHistoryChanged(userId: string) {
    await this.cache.del(UserCacheKeys.searchHistory(userId));
  }

  async onTasteProfileReset(userId: string) {
    await Promise.all([
      this.cache.delByPrefix(UserCacheKeys.prefix(userId)),
      this.cache.delByPrefix(UserCacheKeys.smartShufflePrefix(userId)),
    ]);
  }

  // Safe Admin Public Cache Controls — NEVER touches tunify:user:* or PostgreSQL!
  clearSearchCache() {
    return this.cache.delByPrefix(CACHE_PREFIX.SEARCH);
  }

  async clearDiscoveryCache() {
    const [d, t, p] = await Promise.all([
      this.cache.delByPrefix(CACHE_PREFIX.DISCOVERY),
      this.cache.delByPrefix(CACHE_PREFIX.TRENDING),
      this.cache.delByPrefix(CACHE_PREFIX.POOL),
    ]);
    return d + t + p;
  }

  clearRecommendationCache() {
    return this.cache.delByPrefix(CACHE_PREFIX.RECOMMENDATIONS);
  }

  clearExpiredCache() {
    return this.cache.clearExpired();
  }

  async clearAllPublicCache() {
    const [pub, rec] = await Promise.all([
      this.cache.delByPrefix(CACHE_PREFIX.PUBLIC),
      this.cache.delByPrefix(CACHE_PREFIX.RECOMMENDATIONS),
    ]);
    return pub + rec;
  }
}
