export type Role = 'USER' | 'ARTIST' | 'ADMIN';
export type PlaybackAvailability =
  | 'FULL_TRACK'
  | 'FULL_STREAM'
  | 'PREVIEW_ONLY'
  | 'VIDEO_ONLY'
  | 'METADATA_ONLY';

export interface ExternalUrls {
  appleMusic?: string;
  spotify?: string;
  spotifySearch?: string;
  musicbrainz?: string;
  audius?: string;
}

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

export interface User {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  emailVerified?: boolean;
  createdAt?: string;
  profile: UserProfile | null;
  artistProfile?: {
    id: string;
    name: string;
    slug: string;
    verified: boolean;
  } | null;
  preferences?: UserPreference | null;
  counts?: {
    likedTracks: number;
    playlists: number;
    followedArtists: number;
    followers: number;
    followingUsers: number;
  };
}

export interface UserPreference {
  audioQuality: string;
  explicitFilter: boolean;
  autoplay: boolean;
  crossfadeSeconds: number;
  volume: number;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
  favoriteGenreIds: string[];
  favoriteArtistIds: string[];
  lastTrackId?: string | null;
  lastPositionSec: number;
}

export interface Genre {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  color: string;
  imageUrl?: string | null;
  _count?: { tracks: number };
}

export interface ArtistSummary {
  id: string;
  name: string;
  slug: string;
  bio?: string | null;
  imageUrl?: string | null;
  coverUrl?: string | null;
  country?: string | null;
  region?: string | null;
  verified: boolean;
  monthlyListeners?: number;
  popularity?: number;
  genres?: string[];
  externalUrls?: ExternalUrls | null;
  _count?: { tracks?: number; albums?: number; followers?: number };
}

export interface AlbumSummary {
  id: string;
  title: string;
  slug: string;
  albumType?: string;
  releaseDate?: string | null;
  coverUrl?: string | null;
  description?: string | null;
  popularity?: number;
  externalUrls?: ExternalUrls | null;
  artist: ArtistSummary;
  _count?: { tracks: number };
}

export interface Track {
  id: string;
  title: string;
  slug: string;
  artistId: string;
  albumId?: string | null;
  duration: number;
  trackNumber?: number;
  releaseDate?: string | null;
  coverUrl?: string | null;
  audioUrl?: string | null;
  previewUrl?: string | null;
  playbackAvailability?: PlaybackAvailability;
  isrc?: string | null;
  countryCode?: string | null;
  videoProvider?: string | null;
  videoId?: string | null;
  videoEmbedUrl?: string | null;
  hasLyrics?: boolean;
  hasSubtitles?: boolean;
  externalUrls?: ExternalUrls | null;
  popularity?: number;
  storageKey?: string | null;
  mimeType?: string;
  sourceProvider: string;
  sourceId: string;
  licenseType: string;
  licenseUrl?: string | null;
  attribution: string;
  explicit: boolean;
  playCount: number;
  status?: string;
  bpm?: number | null;
  energy?: number | null;
  valence?: number | null;
  acousticness?: number | null;
  artist: ArtistSummary;
  album?: {
    id: string;
    title: string;
    slug: string;
    coverUrl?: string | null;
    releaseDate?: string | null;
  } | null;
  genres?: Array<{ genre: Genre }>;
  recommendationScore?: number;
  recommendationReason?: string;
  similarityScore?: number;
  playedAt?: string;
  likedAt?: string;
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

export interface TrackLyricsEntry {
  id: string;
  language: string;
  label: string;
  format: 'PLAIN' | 'LRC' | 'WORD_TIMED';
  content: string;
  lines: SyncedLyricLine[];
  isTranslation: boolean;
  sourceProvider: string;
  attribution: string;
}

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export interface TrackSubtitleEntry {
  id: string;
  language: string;
  label: string;
  format: 'VTT' | 'SRT';
  content: string;
  cues: SubtitleCue[];
  sourceProvider: string;
  attribution: string;
}

export interface TrackLyricsPayload {
  trackId: string;
  title: string;
  artistName: string;
  videoProvider?: string | null;
  videoId?: string | null;
  videoEmbedUrl?: string | null;
  hasLyrics: boolean;
  hasSubtitles: boolean;
  lyrics: TrackLyricsEntry[];
  subtitles: TrackSubtitleEntry[];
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
  _count?: { tracks: number; followers: number };
}

export interface PlaylistDetail extends PlaylistSummary {
  isOwner: boolean;
  canEditTracks: boolean;
  isFollowing: boolean;
  tracks: Array<{
    id: string;
    position: number;
    addedAt: string;
    track: Track;
    addedBy?: {
      id: string;
      profile?: { username: string; displayName: string } | null;
    } | null;
  }>;
}

export interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  genre: Genre;
  coverUrl?: string | null;
  trackCount: number;
  tracks: Track[];
}

export interface ListeningRoom {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  hostId: string;
  isPublic: boolean;
  isActive: boolean;
  allowGuestControls: boolean;
  currentTrackId?: string | null;
  isPlaying: boolean;
  playbackPositionMs: number;
  computedPositionMs: number;
  serverTimeMs: number;
  host?: {
    id: string;
    profile?: { username: string; displayName: string; avatarUrl?: string | null } | null;
  };
  currentTrack?: Track | null;
  participants?: Array<{
    id: string;
    userId: string;
    role: string;
    isOnline: boolean;
    user: {
      id: string;
      profile?: { username: string; displayName: string; avatarUrl?: string | null } | null;
    };
  }>;
  queue?: Array<{
    id: string;
    position: number;
    track: Track;
    addedBy?: {
      id: string;
      profile?: { username: string; displayName: string } | null;
    };
  }>;
  _count?: { participants: number; queue: number };
}
