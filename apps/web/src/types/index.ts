export type Role = 'USER' | 'ARTIST' | 'ADMIN';

export type VideoContentType =
  | 'OFFICIAL_MUSIC_VIDEO'
  | 'OFFICIAL_AUDIO'
  | 'LIVE_PERFORMANCE'
  | 'LYRIC_VIDEO'
  | 'COVER'
  | 'REMIX'
  | 'OTHER';

export type SmartShuffleMode =
  | 'my_taste'
  | 'discover'
  | 'global_hits'
  | 'regional_mix'
  | 'kyrgyz_mix'
  | 'kazakh_mix'
  | 'genre_mix'
  | 'favorites_mix';

export interface UserProfile {
  username: string;
  displayName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  country?: string | null;
  website?: string | null;
  isPublic?: boolean;
}

export interface UserPreference {
  countryCode: string;
  preferredLanguages: string[];
  preferredRegions: string[];
  favoriteGenres: string[];
  explicitFilter: boolean;
  autoplay: boolean;
  volume: number;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
  smartShuffleMode: SmartShuffleMode;
  lastVideoId?: string | null;
  lastPositionSec: number;
}

export interface User {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  emailVerified?: boolean;
  createdAt?: string;
  profile: UserProfile | null;
  preferences?: UserPreference | null;
  counts?: {
    likedTracks: number;
    favoriteSongs?: number;
    favoriteArtists?: number;
    playlists: number;
    followers: number;
    followingUsers: number;
  };
}

export interface YouTubeSong {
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
  availability: 'AVAILABLE' | 'REGION_RESTRICTED' | 'UNEMBEDDABLE' | 'UNAVAILABLE';
  embeddable: boolean;
  youtubeUrl: string;
  genre?: string | null;
  countryCode?: string | null;
  language?: string | null;
  category?: string | null;
  tags?: string[];
  descriptionSnippet?: string;
  metadataFetchedAt?: string;
  recommendationReason?: string;
  recommendationScore?: number;
  likedAt?: string;
  playedAt?: string;
  isLiked?: boolean;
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

export interface DiscoveryCategory {
  slug: string;
  title: string;
  subtitle: string;
  group: 'global' | 'kyrgyz' | 'kazakh' | 'central_asia' | 'other_regions';
  groupTitle: string;
  query: string;
  regionCode?: string;
  language?: string;
  genre: string;
  accentColor: string;
}

export interface DiscoveryGroup {
  id: 'global' | 'kyrgyz' | 'kazakh' | 'central_asia' | 'other_regions';
  title: string;
  subtitle: string;
  accentColor: string;
  categories?: DiscoveryCategory[];
}

export interface SmartShuffleModeInfo {
  id: SmartShuffleMode;
  title: string;
  description: string;
  badge: string;
}

export interface SyncedWord {
  startMs: number;
  endMs?: number;
  text: string;
}

export interface SyncedLyricLine {
  timeMs: number;
  endMs?: number;
  text: string;
  words?: SyncedWord[];
}

export interface VideoLyricsEntry {
  id: string;
  language: string;
  label: string;
  format: 'PLAIN' | 'LRC' | 'WORD_TIMED';
  content: string;
  lines: SyncedLyricLine[];
  isTranslation: boolean;
  sourceProvider: string;
  attribution: string;
  licenseNote?: string | null;
}

export interface VideoLyricsPayload {
  videoId: string;
  available: boolean;
  hasLyrics: boolean;
  supportedLanguages: Array<{ code: string; label: string }>;
  lyrics: VideoLyricsEntry[];
  unavailableReason?: string | null;
}

export interface PlaylistSummary {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  coverUrl?: string | null;
  ownerId: string;
  isPublic: boolean;
  isCollaborative: boolean;
  isEditorial?: boolean;
  mood?: string | null;
  shareCode: string;
  updatedAt?: string;
  owner?: {
    id: string;
    profile?: { username: string; displayName: string; avatarUrl?: string | null } | null;
  };
  _count?: { items: number; followers: number };
}

export interface PlaylistDetail extends PlaylistSummary {
  isOwner: boolean;
  canEditTracks: boolean;
  isFollowing: boolean;
  items: Array<{
    id: string;
    position: number;
    addedAt: string;
    song: YouTubeSong;
    addedBy?: {
      id: string;
      profile?: { username: string; displayName: string } | null;
    } | null;
  }>;
}

export interface TasteProfileData {
  summary: {
    totalPlays: number;
    completedPlays: number;
    totalSkips: number;
    totalReplays: number;
    totalListeningMinutes: number;
    totalListeningHours: number;
    uniqueSongs: number;
    uniqueArtists: number;
    completionRate: number;
    peakListeningHour: number;
  };
  topGenres: Array<{ code: string; name: string; score: number; percentage: number }>;
  favoriteArtists: Array<{
    name: string;
    channelId?: string | null;
    score: number;
    plays: number;
    likes: number;
    skips: number;
    discoveredAt: string;
  }>;
  favoriteCountries: Array<{ code: string; name: string; score: number; percentage: number }>;
  favoriteLanguages: Array<{ code: string; name: string; score: number; percentage: number }>;
  mostPlayedSongs: Array<{
    videoId: string;
    title: string;
    artist: string;
    channelId?: string | null;
    thumbnailUrl?: string | null;
    durationSec: number;
    genre?: string | null;
    plays: number;
    completedCount: number;
    lastPlayedAt: string;
  }>;
  recentlyDiscoveredArtists: Array<{
    name: string;
    channelId?: string | null;
    discoveredAt: string;
    plays: number;
  }>;
  listeningTrends: {
    daily: Array<{ date: string; plays: number; minutes: number; skips: number }>;
    hourly: Array<{ hour: number; plays: number }>;
  };
  lastComputedAt: string;
  dataNotice: string;
}
