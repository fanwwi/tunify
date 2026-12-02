import { Injectable, Logger } from '@nestjs/common';
import { IngestedTrackInput, MusicProviderAdapter } from './provider.interface';

interface JamendoTrack {
  id: string;
  name: string;
  duration: number;
  artist_id: string;
  artist_name: string;
  album_id: string;
  album_name: string;
  album_image: string;
  image: string;
  releasedate: string;
  audio: string;
  license_ccurl: string;
  musicinfo?: {
    tags?: {
      genres?: string[];
    };
  };
}

@Injectable()
export class JamendoProvider implements MusicProviderAdapter {
  private readonly logger = new Logger(JamendoProvider.name);
  readonly providerKey = 'jamendo';
  readonly displayName = 'Jamendo Licensed Music API v3.0';
  readonly apiBaseUrl = 'https://api.jamendo.com/v3.0';

  isConfigured(): boolean {
    return Boolean(process.env.JAMENDO_CLIENT_ID?.trim());
  }

  async fetchTracks(options?: { limit?: number; genres?: string[] }): Promise<IngestedTrackInput[]> {
    const clientId = process.env.JAMENDO_CLIENT_ID?.trim();
    if (!clientId) {
      this.logger.warn('JAMENDO_CLIENT_ID is not set — skipping Jamendo ingestion');
      return [];
    }

    const limit = Math.min(options?.limit ?? 100, 200);
    const params = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: String(limit),
      include: 'musicinfo',
      audioformat: 'mp32',
      order: 'popularity_total',
    });

    if (options?.genres?.length) {
      params.set('fuzzytags', options.genres.join('+'));
    }

    try {
      const res = await fetch(`${this.apiBaseUrl}/tracks/?${params.toString()}`);
      if (!res.ok) {
        this.logger.error(`Jamendo API error: HTTP ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { results?: JamendoTrack[] };
      const tracks = data.results ?? [];

      return tracks
        .filter((t) => Boolean(t.audio) && t.duration > 20)
        .map((t) => {
          const rawGenres = t.musicinfo?.tags?.genres?.slice(0, 2) ?? ['Electronic'];
          const genres = rawGenres.map(
            (g) => g.charAt(0).toUpperCase() + g.slice(1).toLowerCase(),
          );
          const releaseDate = t.releasedate ? new Date(t.releasedate) : undefined;
          const licenseUrl = t.license_ccurl || 'https://creativecommons.org/licenses/by-nc-sa/3.0/';

          return {
            title: t.name,
            artistName: t.artist_name,
            artistSourceId: `jamendo_artist_${t.artist_id}`,
            artistImageUrl: t.image || t.album_image,
            albumTitle: t.album_name || t.name,
            albumSourceId: `jamendo_album_${t.album_id}`,
            albumReleaseDate: releaseDate,
            albumCoverUrl: t.album_image || t.image,
            duration: Math.round(t.duration),
            releaseDate,
            coverUrl: t.album_image || t.image,
            audioUrl: t.audio,
            mimeType: 'audio/mpeg',
            genres,
            sourceProvider: this.providerKey,
            sourceId: `jamendo_track_${t.id}`,
            licenseType: 'Jamendo Creative Commons',
            licenseUrl,
            attribution: `"${t.name}" by ${t.artist_name} via Jamendo (${licenseUrl})`,
            explicit: false,
          };
        });
    } catch (err) {
      this.logger.error(`Jamendo ingestion failed: ${(err as Error).message}`);
      return [];
    }
  }
}
