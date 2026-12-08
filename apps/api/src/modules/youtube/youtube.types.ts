import { VideoContentType } from '@prisma/client';

export type VideoAvailabilityStatus =
  | 'AVAILABLE'
  | 'REGION_RESTRICTED'
  | 'UNEMBEDDABLE'
  | 'UNAVAILABLE';

export type YouTubeErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'API_NOT_CONFIGURED'
  | 'UPSTREAM_ERROR'
  | 'NETWORK_ERROR'
  | null;

export interface YouTubeMusicItem {
  videoId: string;
  title: string;
  rawTitle: string;
  artist: string;
  channelId: string;
  channelTitle: string;
  thumbnailUrl: string;
  thumbnailHighUrl?: string;
  durationSec: number;
  publishedAt: string;
  contentType: VideoContentType;
  contentTypeLabel: string;
  verifiedOfficial: boolean;
  availability: VideoAvailabilityStatus;
  embeddable: boolean;
  youtubeUrl: string;
  genre?: string | null;
  countryCode?: string | null;
  language?: string | null;
  category?: string | null;
  tags?: string[];
  descriptionSnippet?: string;
  viewCount?: number;
  likeCount?: number;
  metadataFetchedAt: string;
  recommendationReason?: string;
  recommendationScore?: number;
}

export interface YouTubeArtistSummary {
  channelId: string;
  name: string;
  thumbnailUrl?: string | null;
  description?: string | null;
  country?: string | null;
  sampleVideoCount?: number;
  youtubeChannelUrl: string;
}

export interface YouTubeAlbumSummary {
  albumKey: string;
  title: string;
  artistName: string;
  channelId?: string | null;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
  youtubePlaylistUrl?: string | null;
  videoIds?: string[];
}

export interface YouTubeSearchResponse {
  query: string;
  normalizedQuery?: string;
  items: YouTubeMusicItem[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  regionCode?: string;
  language?: string;
  fetchedAt: string;
  cached: boolean;
  staleFallback?: boolean;
  apiConfigured: boolean;
  quotaExceeded: boolean;
  errorCode: YouTubeErrorCode;
  warning?: string;
}

export interface YouTubeMethodCostStats {
  calls: number;
  units: number;
}

export interface YouTubeQuotaStatus {
  configured: boolean;
  dateKey: string;
  unitsUsed: number;
  dailyLimit: number;
  softLimit: number;
  remainingUnits: number;
  softLimitReached: boolean;
  searchQueriesUsed: number;
  searchQueriesLimit: number;
  searchQueriesRemaining: number;
  searchLimitReached: boolean;
  quotaExhaustedToday: boolean;
  requestsToday: number;
  cacheHitsToday: number;
  cacheMissesToday: number;
  cacheHitRate: number;
  deduplicatedToday: number;
  errors429Today: number;
  methodBreakdown: Record<string, YouTubeMethodCostStats>;
  last429At: string | null;
  quotaResetNote: string;
}
