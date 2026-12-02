import { VideoContentType } from '@prisma/client';

export type VideoAvailabilityStatus =
  | 'AVAILABLE'
  | 'REGION_RESTRICTED'
  | 'UNEMBEDDABLE'
  | 'UNAVAILABLE';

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
  metadataFetchedAt: string;
  // Optional recommendation annotations (never YouTube views/fake rankings)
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
  items: YouTubeMusicItem[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  regionCode?: string;
  language?: string;
  fetchedAt: string;
  cached: boolean;
  apiConfigured: boolean;
  quotaExceeded: boolean;
  warning?: string;
}

export interface YouTubeQuotaStatus {
  configured: boolean;
  dateKey: string;
  unitsUsed: number;
  dailyLimit: number;
  softLimit: number;
  remainingUnits: number;
  softLimitReached: boolean;
  requestsToday: number;
  cacheHitsToday: number;
  deduplicatedToday: number;
}
