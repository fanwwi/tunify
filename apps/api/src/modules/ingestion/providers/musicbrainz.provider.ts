import { Injectable, Logger } from '@nestjs/common';

export interface MusicBrainzEnrichment {
  artistMbid?: string;
  country?: string;
  coverArtUrl?: string;
}

@Injectable()
export class MusicBrainzProvider {
  private readonly logger = new Logger(MusicBrainzProvider.name);
  private lastRequestAt = 0;

  private async rateLimitedFetch(url: string): Promise<Response | null> {
    const now = Date.now();
    const wait = Math.max(0, 1100 - (now - this.lastRequestAt));
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    this.lastRequestAt = Date.now();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            process.env.MUSICBRAINZ_USER_AGENT ||
            'SonoraMusicPlatform/1.0.0 (https://sonora.app)',
          Accept: 'application/json',
        },
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async enrichArtistAndCover(artistName: string, albumTitle?: string): Promise<MusicBrainzEnrichment> {
    const result: MusicBrainzEnrichment = {};
    try {
      const artistUrl = `https://musicbrainz.org/ws/2/artist/?query=artist:${encodeURIComponent(artistName)}&fmt=json&limit=1`;
      const res = await this.rateLimitedFetch(artistUrl);
      if (res?.ok) {
        const data = (await res.json()) as {
          artists?: Array<{ id: string; country?: string; score?: number }>;
        };
        const match = data.artists?.[0];
        if (match && (match.score ?? 0) >= 85) {
          result.artistMbid = match.id;
          result.country = match.country;
        }
      }

      if (albumTitle) {
        const rgUrl = `https://musicbrainz.org/ws/2/release-group/?query=releasegroup:${encodeURIComponent(albumTitle)}%20AND%20artist:${encodeURIComponent(artistName)}&fmt=json&limit=1`;
        const rgRes = await this.rateLimitedFetch(rgUrl);
        if (rgRes?.ok) {
          const rgData = (await rgRes.json()) as {
            'release-groups'?: Array<{ id: string; score?: number }>;
          };
          const rg = rgData['release-groups']?.[0];
          if (rg && (rg.score ?? 0) >= 85) {
            const coverCheck = await fetch(
              `https://coverartarchive.org/release-group/${rg.id}/front-500`,
              { method: 'HEAD' },
            ).catch(() => null);
            if (coverCheck?.ok) {
              result.coverArtUrl = `https://coverartarchive.org/release-group/${rg.id}/front-500`;
            }
          }
        }
      }
    } catch (err) {
      this.logger.debug(`MusicBrainz lookup skipped for ${artistName}: ${(err as Error).message}`);
    }
    return result;
  }
}
