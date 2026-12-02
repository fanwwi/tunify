export interface IngestedTrackInput {
  title: string;
  artistName: string;
  artistSourceId?: string;
  artistImageUrl?: string;
  artistBio?: string;
  albumTitle?: string;
  albumSourceId?: string;
  albumReleaseDate?: Date;
  albumCoverUrl?: string;
  duration: number; // seconds
  trackNumber?: number;
  releaseDate?: Date;
  coverUrl?: string;
  audioUrl: string;
  mimeType?: string;
  genres: string[];
  sourceProvider: string;
  sourceId: string;
  licenseType: string;
  licenseUrl?: string;
  attribution: string;
  explicit?: boolean;
  bpm?: number;
  energy?: number;
  valence?: number;
  acousticness?: number;
}

export interface MusicProviderAdapter {
  readonly providerKey: string;
  readonly displayName: string;
  readonly apiBaseUrl: string;
  isConfigured(): boolean;
  fetchTracks(options?: { limit?: number; genres?: string[] }): Promise<IngestedTrackInput[]>;
}
