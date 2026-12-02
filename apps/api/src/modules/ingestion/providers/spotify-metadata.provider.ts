import { Injectable, Logger } from '@nestjs/common';

/**
 * Official Spotify Web API Metadata Adapter (Metadata & External Links Only).
 * Activates when SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are configured.
 * Strictly respects Spotify Developer Terms: never attempts unauthorized audio streaming.
 */
@Injectable()
export class SpotifyMetadataProvider {
  private readonly logger = new Logger(SpotifyMetadataProvider.name);
  readonly providerKey = 'spotify_metadata';
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;

  isConfigured(): boolean {
    return Boolean(
      process.env.SPOTIFY_CLIENT_ID?.trim() &&
        process.env.SPOTIFY_CLIENT_SECRET?.trim(),
    );
  }

  private async getClientToken(): Promise<string | null> {
    if (!this.isConfigured()) return null;
    if (this.accessToken && Date.now() < this.tokenExpiresAt - 30_000) {
      return this.accessToken;
    }

    const creds = Buffer.from(
      `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
    ).toString('base64');

    try {
      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${creds}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { access_token: string; expires_in: number };
      this.accessToken = data.access_token;
      this.tokenExpiresAt = Date.now() + data.expires_in * 1000;
      return this.accessToken;
    } catch (err) {
      this.logger.warn(`Spotify token exchange failed: ${(err as Error).message}`);
      return null;
    }
  }

  async lookupArtistMetadata(name: string): Promise<{
    spotifyId?: string;
    spotifyUrl?: string;
    imageUrl?: string;
    popularity?: number;
    followers?: number;
    genres?: string[];
  } | null> {
    const token = await this.getClientToken();
    if (!token) return null;

    try {
      const res = await fetch(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(name)}&type=artist&limit=1`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        artists?: {
          items?: Array<{
            id: string;
            external_urls?: { spotify?: string };
            images?: Array<{ url: string }>;
            popularity?: number;
            followers?: { total?: number };
            genres?: string[];
          }>;
        };
      };
      const item = data.artists?.items?.[0];
      if (!item) return null;
      return {
        spotifyId: item.id,
        spotifyUrl: item.external_urls?.spotify,
        imageUrl: item.images?.[0]?.url,
        popularity: item.popularity,
        followers: item.followers?.total,
        genres: item.genres,
      };
    } catch {
      return null;
    }
  }
}
