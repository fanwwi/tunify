export type CacheNamespace =
  | 'search'
  | 'discovery'
  | 'smartShuffle'
  | 'user'
  | 'videoMeta'
  | 'system';

/**
 * TUNIFY 5.1 Centralized TTL Policies (in seconds)
 * Compliant with YouTube API Data Policies (no indefinite storage of YouTube API data).
 */
export const CACHE_TTL = {
  // Global Search Results: 2 hours (1-6h policy)
  SEARCH_RESULTS: 2 * 60 * 60,
  // Song / Video Metadata: 12 hours (<= 24h YouTube freshness compliance)
  VIDEO_METADATA: 12 * 60 * 60,
  // Discovery Categories (48 global & regional categories): 8 hours (6-12h policy)
  DISCOVERY_CATEGORY: 8 * 60 * 60,
  // Home Discovery Feed: 6 hours (6-12h policy)
  DISCOVERY_HOME: 6 * 60 * 60,
  // Popular & Trending charts: 2 hours (1-3h policy)
  TRENDING: 2 * 60 * 60,
  // Shared Discovery & Search candidate pool: 8 hours
  CANDIDATE_POOL: 8 * 60 * 60,
  // Stale fallback during QUOTA_EXCEEDED: max 24 hours (compliant refresh window)
  STALE_FALLBACK: 24 * 60 * 60,
  // Personalized Smart Shuffle queues: 20 minutes (15-30m policy)
  SMART_SHUFFLE_QUEUE: 20 * 60,
  // User Cache (invalidated automatically on write via cache-aside + event invalidation)
  USER_FAVORITES: 24 * 60 * 60,
  USER_PLAYLISTS: 24 * 60 * 60,
  USER_PREFERENCES: 24 * 60 * 60,
  USER_SEARCH_HISTORY: 24 * 60 * 60,
  USER_RECENTLY_PLAYED: 10 * 60,
  USER_TASTE_PROFILE: 30 * 60,
  PLAYLIST_DETAIL: 15 * 60,
} as const;

export const SMART_SHUFFLE_ALGO_VERSION = 'v5.4';

export const CACHE_PREFIX = {
  PUBLIC: 'tunify:public:',
  SEARCH: 'tunify:public:search:',
  VIDEO_META: 'tunify:public:video:',
  DISCOVERY: 'tunify:public:discovery:',
  TRENDING: 'tunify:public:trending:',
  POOL: 'tunify:public:pool:',
  STALE: 'tunify:public:stale:',
  RECOMMENDATIONS: 'tunify:rec:',
  USER: 'tunify:user:',
  PLAYLIST: 'tunify:playlist:',
  QUOTA: 'tunify:sys:quota:',
  LOCK: 'tunify:lock:',
} as const;

export const UserCacheKeys = {
  prefix: (userId: string) => `${CACHE_PREFIX.USER}${userId}:`,
  libraryOverview: (userId: string) => `${CACHE_PREFIX.USER}${userId}:library:overview`,
  favoriteSongs: (userId: string, page = 1, limit = 50) =>
    `${CACHE_PREFIX.USER}${userId}:favorites:songs:${page}:${limit}`,
  favoriteSongsPrefix: (userId: string) => `${CACHE_PREFIX.USER}${userId}:favorites:songs:`,
  favoriteIds: (userId: string) => `${CACHE_PREFIX.USER}${userId}:favorites:ids`,
  recentlyPlayed: (userId: string, limit = 30) =>
    `${CACHE_PREFIX.USER}${userId}:recent:${limit}`,
  recentlyPlayedPrefix: (userId: string) => `${CACHE_PREFIX.USER}${userId}:recent:`,
  searchHistory: (userId: string) => `${CACHE_PREFIX.USER}${userId}:search:history`,
  tasteProfile: (userId: string) => `${CACHE_PREFIX.USER}${userId}:taste:profile`,
  preferences: (userId: string) => `${CACHE_PREFIX.USER}${userId}:preferences`,
  smartShufflePrefix: (userId: string) => `${CACHE_PREFIX.RECOMMENDATIONS}smart:${userId}:`,
  playlistDetail: (playlistId: string, viewerScope: string) =>
    `${CACHE_PREFIX.PLAYLIST}${playlistId}:${viewerScope}`,
  playlistDetailPrefix: (playlistId: string) => `${CACHE_PREFIX.PLAYLIST}${playlistId}:`,
};
