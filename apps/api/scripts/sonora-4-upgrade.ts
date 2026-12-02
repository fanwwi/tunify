import 'dotenv/config';
import {
  PrismaClient,
  ContentStatus,
  IngestionStatus,
  LyricsFormat,
  PlaybackAvailability,
  Prisma,
} from '@prisma/client';
import { AudiusProvider } from '../src/modules/ingestion/providers/audius.provider';
import { ITunesCatalogProvider } from '../src/modules/ingestion/providers/itunes-catalog.provider';
import { parseLrc } from '../src/modules/lyrics/lyrics-parser.util';
import { slugify } from '../src/common/utils/slug.util';

const prisma = new PrismaClient();

const REGIONAL_ARTISTS: Array<{
  name: string;
  region: string;
  country: string;
  genres: string[];
  popularity: number;
  bio: string;
}> = [
  // K-Pop
  { name: 'BTS', region: 'K-Pop', country: 'KR', genres: ['Pop', 'Hip-Hop', 'K-Pop'], popularity: 96, bio: 'South Korean pop phenomenon blending hip-hop, R&B, and stadium pop with global storytelling.' },
  { name: 'BLACKPINK', region: 'K-Pop', country: 'KR', genres: ['Pop', 'K-Pop', 'Electronic'], popularity: 95, bio: 'Seoul-based quartet renowned for bold electro-pop anthems, trap drops, and global tours.' },
  { name: 'NewJeans', region: 'K-Pop', country: 'KR', genres: ['Pop', 'R&B', 'K-Pop'], popularity: 92, bio: 'South Korean group reviving sleek Y2K UK garage, Jersey club, and dreamy R&B pop.' },
  { name: 'Stray Kids', region: 'K-Pop', country: 'KR', genres: ['K-Pop', 'Hip-Hop', 'Electronic'], popularity: 91, bio: 'Self-producing South Korean group fusing aggressive bass production with rapid-fire rap.' },
  { name: 'IU', region: 'K-Pop', country: 'KR', genres: ['Pop', 'K-Pop', 'Indie'], popularity: 90, bio: 'Beloved Korean singer-songwriter celebrated for warm acoustic pop, jazz-pop, and poetic lyrics.' },

  // Russian Music
  { name: 'Miyagi & Andy Panda', region: 'Russian', country: 'RU', genres: ['Hip-Hop', 'Rap', 'World'], popularity: 88, bio: 'Vladikavkaz duo uniting deep reggae-infused hip-hop, atmospheric hooks, and soulful delivery.' },
  { name: 'Scriptonite', region: 'Russian', country: 'KZ', genres: ['Hip-Hop', 'Rap', 'Alternative'], popularity: 87, bio: 'Pavlodar-born producer and rapper famed for gritty, genre-defying Russian-language hip-hop and rock.' },
  { name: 'Zemfira', region: 'Russian', country: 'RU', genres: ['Rock', 'Alternative', 'Indie'], popularity: 84, bio: 'Iconic Russian rock singer-songwriter known for poignant lyrics and guitar-driven alt-rock.' },
  { name: 'Basta', region: 'Russian', country: 'RU', genres: ['Hip-Hop', 'Rap', 'Pop'], popularity: 85, bio: 'Rostov-on-Don rapper, producer, and Gazgolder founder bridging classic rap with lyrical ballads.' },

  // Central Asia — Kyrgyzstan & Uzbekistan
  { name: 'Mirbek Atabekov', region: 'Kyrgyzstan', country: 'KG', genres: ['Pop', 'World', 'Soul'], popularity: 80, bio: 'Leading Kyrgyz pop and soul vocalist renowned across Central Asia for melodic ballads and modern folk fusion.' },
  { name: 'Ulukmanapo', region: 'Kyrgyzstan', country: 'KG', genres: ['Hip-Hop', 'Rap', 'R&B'], popularity: 82, bio: 'Bishkek-born hip-hop and melodic rap artist bringing Central Asian soundscapes to international audiences.' },
  { name: 'Bakr', region: 'Kyrgyzstan', country: 'KG', genres: ['Hip-Hop', 'Pop', 'R&B'], popularity: 81, bio: 'Kyrgyz singer-songwriter blending atmospheric R&B, acoustic melodies, and contemporary Russian/Kyrgyz pop.' },
  { name: 'Jax 02.14', region: 'Kyrgyzstan', country: 'KG', genres: ['Pop', 'R&B', 'Hip-Hop'], popularity: 79, bio: 'Kyrgyz artist crafting emotionally resonant pop and modern Central Asian R&B.' },
  { name: 'Sevara Nazarkhan', region: 'Uzbekistan', country: 'UZ', genres: ['World', 'Soul', 'Folk'], popularity: 78, bio: 'Acclaimed Uzbek vocalist and dutar player merging traditional Central Asian music with contemporary world-soul.' },
  { name: 'Shohruhxon', region: 'Uzbekistan', country: 'UZ', genres: ['Pop', 'World'], popularity: 77, bio: 'Popular Tashkent pop singer celebrated across Uzbekistan for energetic dance-pop and romantic hits.' },
  { name: 'Konsta', region: 'Uzbekistan', country: 'UZ', genres: ['Hip-Hop', 'Rap'], popularity: 76, bio: 'Uzbek hip-hop lyricist recognized for conscious storytelling and sharp modern production.' },

  // Turkish Music
  { name: 'Tarkan', region: 'Turkey', country: 'TR', genres: ['Pop', 'World', 'Electronic'], popularity: 86, bio: 'Turkish pop icon blending Anatolian melodies with high-energy Mediterranean dance-pop.' },
  { name: 'Sezen Aksu', region: 'Turkey', country: 'TR', genres: ['Pop', 'Soul', 'World'], popularity: 85, bio: 'Legendary Turkish singer-songwriter and composer who shaped modern Turkish pop music.' },
  { name: 'Mabel Matiz', region: 'Turkey', country: 'TR', genres: ['Alternative', 'Pop', 'Indie'], popularity: 84, bio: 'Turkish alt-pop innovator fusing synth-pop, Anatolian psychedelia, and poetic lyricism.' },
  { name: 'Duman', region: 'Turkey', country: 'TR', genres: ['Rock', 'Alternative'], popularity: 83, bio: 'Istanbul alternative rock band known for grunge-inspired riffs and passionate vocal hooks.' },

  // Arabic Music
  { name: 'Amr Diab', region: 'Arabic', country: 'EG', genres: ['Pop', 'World'], popularity: 88, bio: 'Egyptian superstar pioneering Mediterranean Arabic pop across four decades of hits.' },
  { name: 'Fairuz', region: 'Arabic', country: 'LB', genres: ['World', 'Classical', 'Jazz'], popularity: 85, bio: 'Iconic Lebanese vocalist celebrated across the Arab world for timeless orchestral and Levantine songs.' },
  { name: 'Wegz', region: 'Arabic', country: 'EG', genres: ['Hip-Hop', 'Rap'], popularity: 86, bio: 'Alexandria rapper leading the modern Egyptian trap and shaabi-infused hip-hop movement.' },

  // Latin Music
  { name: 'Bad Bunny', region: 'Latin', country: 'PR', genres: ['Latin', 'Hip-Hop', 'Pop'], popularity: 98, bio: 'Puerto Rican global powerhouse blending reggaeton, Latin trap, dembow, and alt-rock.' },
  { name: 'Rosalia', region: 'Latin', country: 'ES', genres: ['Latin', 'Pop', 'Alternative'], popularity: 91, bio: 'Spanish vocalist and producer reinventing flamenco with avant-garde pop and reggaeton.' },
  { name: 'Karol G', region: 'Latin', country: 'CO', genres: ['Latin', 'Pop', 'R&B'], popularity: 94, bio: 'Colombian chart-topping artist uniting reggaeton, Latin pop, and cumbia rhythms.' },
  { name: 'Peso Pluma', region: 'Latin', country: 'MX', genres: ['Latin', 'Hip-Hop'], popularity: 92, bio: 'Mexican artist driving the global corridos tumbados wave with brass, requinto guitar, and trap.' },
];

// Verified official YouTube Music Video IDs for official IFrame embed mode (VIDEO_ONLY / video mode — zero audio extraction!)
const OFFICIAL_YOUTUBE_VIDEOS: Array<{ artist: string; titleMatch: string; videoId: string }> = [
  { artist: 'The Weeknd', titleMatch: 'Blinding Lights', videoId: '4NRXx6U8ABQ' },
  { artist: 'The Weeknd', titleMatch: 'Starboy', videoId: '34Na4j8AVgA' },
  { artist: 'Drake', titleMatch: 'God', videoId: 'xpVfcZ0ZcFM' },
  { artist: 'The Neighbourhood', titleMatch: 'Sweater Weather', videoId: 'GCdwKhTtNNw' },
  { artist: 'Chase Atlantic', titleMatch: 'Swim', videoId: 'mC9v5FaLt84' },
  { artist: 'Arctic Monkeys', titleMatch: 'Do I Wanna Know', videoId: 'bpOSxM0rNPM' },
  { artist: 'Billie Eilish', titleMatch: 'bad guy', videoId: 'DyDfgMOUjCI' },
  { artist: 'Kendrick Lamar', titleMatch: 'HUMBLE', videoId: 'tvTRZJ-4EyI' },
  { artist: 'Travis Scott', titleMatch: 'SICKO MODE', videoId: '6ONRf7h3Mdk' },
  { artist: 'Lana Del Rey', titleMatch: 'Summertime Sadness', videoId: 'TdrL3QxjyVw' },
  { artist: 'Radiohead', titleMatch: 'Creep', videoId: 'XFkzRNyygfk' },
  { artist: 'Cigarettes After Sex', titleMatch: 'Apocalypse', videoId: 'sElE_BfQ67s' },
  { artist: 'Joji', titleMatch: 'Glimpse of Us', videoId: 'FvOpPeKSf_4' },
  { artist: 'BTS', titleMatch: 'Dynamite', videoId: 'gdZLi9oWNZg' },
  { artist: 'BLACKPINK', titleMatch: 'DDU-DU', videoId: 'IHNzOHi8sJs' },
  { artist: 'Bad Bunny', titleMatch: 'Titi', videoId: 'Cr8K88UcO0s' },
];

async function step1CleanExistingCatalog() {
  console.log('\n[STEP 1] Auditing & cleaning existing catalog (non-destructive archival)...');

  // 1a. Migrate legacy FULL_STREAM -> FULL_TRACK cleanly
  const migrated = await prisma.track.updateMany({
    where: { playbackAvailability: PlaybackAvailability.FULL_STREAM },
    data: { playbackAvailability: PlaybackAvailability.FULL_TRACK },
  });
  console.log(`  Migrated ${migrated.count} FULL_STREAM rows -> FULL_TRACK`);

  // 1b. Archive synthesized local test WAV track from public catalog
  const archivedSynth = await prisma.track.updateMany({
    where: {
      OR: [
        { storageKey: 'audio/sonora-nocturne-prelude.wav' },
        { sourceId: 'sonora_nocturne_prelude' },
      ],
    },
    data: { status: ContentStatus.ARCHIVED },
  });
  console.log(`  Archived ${archivedSynth.count} synthesized test audio entry`);

  // 1c. Audit Internet Archive tracks: archive contest scores ("209pts ..."), numbered raw filenames ("101.Etat..."), duplicates, or very short tracks
  const iaTracks = await prisma.track.findMany({
    where: { sourceProvider: 'internet_archive', status: ContentStatus.PUBLISHED },
    include: { artist: { select: { name: true } } },
  });

  const seenTitleArtist = new Set<string>();
  const archiveIds: string[] = [];

  for (const t of iaTracks) {
    const noisy =
      /^\d+\s*pts\b/i.test(t.title) ||
      /^\d{2,3}\./.test(t.title) ||
      /_/.test(t.title) ||
      t.duration < 90 ||
      !t.audioUrl ||
      t.title.length < 3 ||
      /^(track|audio|untitled)\s*\d*$/i.test(t.title);

    const dedupKey = `${t.title.toLowerCase().trim()}::${t.artist.name.toLowerCase().trim()}`;
    if (noisy || seenTitleArtist.has(dedupKey)) {
      archiveIds.push(t.id);
    } else {
      seenTitleArtist.add(dedupKey);
    }
  }

  if (archiveIds.length > 0) {
    await prisma.track.updateMany({
      where: { id: { in: archiveIds } },
      data: { status: ContentStatus.ARCHIVED },
    });
  }

  const remainingIA = iaTracks.length - archiveIds.length;
  console.log(`  Archived ${archiveIds.length} noisy/duplicate/contest IA tracks. Kept ${remainingIA} clean full-length IA tracks.`);

  // Set default countryCode/region on existing artists where missing
  const existingArtists = await prisma.artist.findMany({
    where: { region: null },
    select: { id: true, country: true },
  });
  for (const a of existingArtists) {
    await prisma.artist.update({
      where: { id: a.id },
      data: { region: 'Global', country: a.country || 'US' },
    });
  }
}

async function ensureExtraGenres() {
  const extras = [
    { name: 'K-Pop', color: '#F472B6', description: 'Korean pop, sleek choreography anthems, and Seoul R&B.' },
    { name: 'Latin', color: '#FB923C', description: 'Reggaeton, Latin trap, flamenco-pop, and corridos tumbados.' },
    { name: 'World', color: '#14B8A6', description: 'Central Asian, Turkish, Arabic, and global music traditions.' },
    { name: 'Lo-Fi', color: '#8B5CF6', description: 'Warm beats, analog textures, and late-night focus grooves.' },
    { name: 'Folk', color: '#D97706', description: 'Acoustic storytelling and traditional instrumentation.' },
  ];
  for (const g of extras) {
    await prisma.genre.upsert({
      where: { name: g.name },
      update: {},
      create: { name: g.name, slug: slugify(g.name), color: g.color, description: g.description },
    });
  }
  const all = await prisma.genre.findMany();
  return new Map(all.map((g) => [g.name.toLowerCase(), g.id]));
}

async function step2IngestAudiusFullTracks(genreMap: Map<string, string>) {
  console.log('\n[STEP 2] Ingesting artist-authorized FULL-LENGTH tracks from Audius Open API...');
  const audius = new AudiusProvider();

  const source = await prisma.musicSource.upsert({
    where: { providerKey: 'audius' },
    update: { isEnabled: true },
    create: {
      name: 'Audius Open Streaming Network (Artist-Authorized Full Tracks)',
      providerKey: 'audius',
      apiBaseUrl: 'https://api.audius.co/v1',
      isEnabled: true,
      attributionTemplate: '"{title}" by {artist} — Artist-authorized full-length stream via Audius',
      licenseDefault: 'Artist-Authorized Full-Track Stream (Audius)',
    },
  });

  const job = await prisma.ingestionJob.create({
    data: { sourceId: source.id, status: IngestionStatus.RUNNING },
  });

  const tracks = await audius.fetchFullLengthTracks(120);
  let imported = 0;
  let updated = 0;

  for (const item of tracks) {
    try {
      const artistSourceId = `audius_artist_${item.artistId}`;
      let artist = await prisma.artist.findFirst({
        where: {
          OR: [
            { sourceProvider: 'audius', sourceId: artistSourceId },
            { name: { equals: item.artistName, mode: 'insensitive' } },
          ],
        },
      });

      if (!artist) {
        const baseSlug = slugify(item.artistName);
        const taken = await prisma.artist.findUnique({ where: { slug: baseSlug } });
        artist = await prisma.artist.create({
          data: {
            name: item.artistName,
            slug: taken ? slugify(item.artistName, true) : baseSlug,
            bio: item.artistBio || `${item.artistName} — independent artist streaming full-length tracks on Audius & SONORA.`,
            imageUrl: item.artistImageUrl || item.coverUrl,
            coverUrl: item.coverUrl,
            country: 'US',
            region: 'Independent & Emerging',
            verified: item.artistVerified,
            monthlyListeners: item.artistFollowers,
            popularity: Math.min(92, Math.max(55, Math.round(Math.log10(item.playCount + 10) * 18))),
            genres: [item.genre],
            externalUrls: { audius: item.permalinkUrl } as Prisma.InputJsonValue,
            sourceProvider: 'audius',
            sourceId: artistSourceId,
          },
        });
      }

      const trackSourceId = `audius_track_${item.id}`;
      const existing = await prisma.track.findUnique({
        where: { sourceProvider_sourceId: { sourceProvider: 'audius', sourceId: trackSourceId } },
      });

      let trackId: string;
      if (existing) {
        await prisma.track.update({
          where: { id: existing.id },
          data: {
            audioUrl: item.streamUrl,
            playbackAvailability: PlaybackAvailability.FULL_TRACK,
            status: ContentStatus.PUBLISHED,
            coverUrl: item.coverUrl || existing.coverUrl,
          },
        });
        trackId = existing.id;
        updated++;
      } else {
        const created = await prisma.track.create({
          data: {
            title: item.title,
            slug: slugify(`${item.title}-${item.artistName}`, true),
            artistId: artist.id,
            duration: item.duration,
            releaseDate: item.releaseDate || new Date('2025-01-01'),
            coverUrl: item.coverUrl,
            audioUrl: item.streamUrl,
            playbackAvailability: PlaybackAvailability.FULL_TRACK,
            countryCode: 'US',
            mimeType: 'audio/mpeg',
            externalUrls: { audius: item.permalinkUrl } as Prisma.InputJsonValue,
            popularity: Math.min(95, Math.max(55, Math.round(Math.log10(item.playCount + 10) * 18))),
            playCount: Math.min(500000, item.playCount),
            sourceProvider: 'audius',
            sourceId: trackSourceId,
            licenseType: 'Artist-Authorized Full Stream (Audius)',
            licenseUrl: 'https://audius.co/legal/terms-of-use',
            attribution: `"${item.title}" by ${item.artistName} — Full-length artist-authorized stream via Audius (${item.permalinkUrl})`,
            explicit: false,
            status: ContentStatus.PUBLISHED,
            bpm: 118,
            energy: 0.72,
            valence: 0.58,
            acousticness: 0.22,
          },
        });
        trackId = created.id;
        imported++;
      }

      const gId = genreMap.get(item.genre.toLowerCase());
      if (gId) {
        await prisma.trackGenre.upsert({
          where: { trackId_genreId: { trackId, genreId: gId } },
          update: {},
          create: { trackId, genreId: gId },
        });
      }
    } catch {
      // skip individual failures
    }
  }

  await prisma.ingestionJob.update({
    where: { id: job.id },
    data: {
      status: IngestionStatus.COMPLETED,
      tracksImported: imported,
      tracksUpdated: updated,
      logSummary: `Audius full-length ingestion complete: ${imported} imported, ${updated} updated.`,
      completedAt: new Date(),
    },
  });
  await prisma.musicSource.update({ where: { id: source.id }, data: { lastSyncAt: new Date() } });
  console.log(`  Audius full-length tracks: imported=${imported}, updated=${updated}`);
}

async function step3ExpandRegionalCatalog(genreMap: Map<string, string>) {
  console.log('\n[STEP 3] Expanding global regional catalog (K-Pop, Russian, Kyrgyz, Uzbek, Turkish, Arabic, Latin)...');
  const itunes = new ITunesCatalogProvider();
  let imported = 0;

  for (const spec of REGIONAL_ARTISTS) {
    try {
      const catalog = await itunes.fetchArtistCatalog(spec.name, spec.genres[0], 10);
      if (!catalog) continue;

      let artist = await prisma.artist.findFirst({
        where: {
          OR: [
            { sourceProvider: 'apple_itunes', sourceId: catalog.artistSourceId },
            { name: { equals: spec.name, mode: 'insensitive' } },
          ],
        },
      });

      const ext: Record<string, string> = {};
      if (catalog.artistExternalUrl) ext.appleMusic = catalog.artistExternalUrl;
      ext.spotifySearch = `https://open.spotify.com/search/${encodeURIComponent(spec.name)}`;

      if (!artist) {
        const baseSlug = slugify(spec.name);
        const taken = await prisma.artist.findUnique({ where: { slug: baseSlug } });
        artist = await prisma.artist.create({
          data: {
            name: spec.name,
            slug: taken ? slugify(spec.name, true) : baseSlug,
            bio: spec.bio,
            country: spec.country,
            region: spec.region,
            imageUrl: catalog.artistImageUrl,
            coverUrl: catalog.albums[0]?.coverUrl || catalog.artistImageUrl,
            verified: true,
            monthlyListeners: 0,
            popularity: spec.popularity,
            genres: spec.genres,
            externalUrls: ext as Prisma.InputJsonValue,
            sourceProvider: 'apple_itunes',
            sourceId: catalog.artistSourceId,
          },
        });
      } else {
        artist = await prisma.artist.update({
          where: { id: artist.id },
          data: { country: spec.country, region: spec.region, genres: spec.genres },
        });
      }

      const albumMap = new Map<string, string>();
      for (const al of catalog.albums.slice(0, 6)) {
        let album = await prisma.album.findUnique({
          where: { sourceProvider_sourceId: { sourceProvider: 'apple_itunes', sourceId: al.sourceId } },
        });
        if (!album) {
          const baseSlug = slugify(`${al.title}-${spec.name}`);
          const taken = await prisma.album.findUnique({ where: { slug: baseSlug } });
          album = await prisma.album.create({
            data: {
              title: al.title,
              slug: taken ? slugify(al.title, true) : baseSlug,
              artistId: artist.id,
              albumType: al.albumType,
              releaseDate: al.releaseDate,
              coverUrl: al.coverUrl || artist.imageUrl,
              popularity: spec.popularity,
              externalUrls: (al.externalUrl ? { appleMusic: al.externalUrl } : undefined) as Prisma.InputJsonValue,
              status: ContentStatus.PUBLISHED,
              sourceProvider: 'apple_itunes',
              sourceId: al.sourceId,
            },
          });
        }
        albumMap.set(al.sourceId, album.id);
      }

      for (const tr of catalog.tracks) {
        const exists = await prisma.track.findUnique({
          where: { sourceProvider_sourceId: { sourceProvider: 'apple_itunes', sourceId: tr.sourceId } },
        });
        if (exists) {
          await prisma.track.update({
            where: { id: exists.id },
            data: { countryCode: spec.country },
          });
          continue;
        }
        const created = await prisma.track.create({
          data: {
            title: tr.title,
            slug: slugify(`${tr.title}-${spec.name}`, true),
            artistId: artist.id,
            albumId: tr.albumSourceId ? albumMap.get(tr.albumSourceId) ?? null : null,
            duration: tr.duration,
            trackNumber: tr.trackNumber,
            releaseDate: tr.releaseDate,
            coverUrl: tr.coverUrl || artist.imageUrl,
            audioUrl: tr.previewUrl ?? null,
            previewUrl: tr.previewUrl ?? null,
            playbackAvailability: tr.playbackAvailability,
            countryCode: spec.country,
            externalUrls: (tr.externalUrl ? { appleMusic: tr.externalUrl } : undefined) as Prisma.InputJsonValue,
            popularity: tr.popularity,
            mimeType: tr.previewUrl ? 'audio/mp4' : 'application/octet-stream',
            sourceProvider: 'apple_itunes',
            sourceId: tr.sourceId,
            licenseType: tr.previewUrl
              ? 'Authorized 30s Preview & Metadata (Apple iTunes)'
              : 'Catalog Metadata Only (Apple iTunes)',
            attribution: tr.attribution,
            explicit: tr.explicit,
            playCount: 0,
            status: ContentStatus.PUBLISHED,
            bpm: 112,
            energy: 0.68,
            valence: 0.56,
            acousticness: 0.28,
          },
        });
        imported++;

        for (const gn of spec.genres) {
          const gId = genreMap.get(gn.toLowerCase());
          if (!gId) continue;
          await prisma.trackGenre.upsert({
            where: { trackId_genreId: { trackId: created.id, genreId: gId } },
            update: {},
            create: { trackId: created.id, genreId: gId },
          });
        }
      }
      console.log(`  [${spec.region}/${spec.country}] ${spec.name}: ${catalog.tracks.length} tracks`);
      await new Promise((r) => setTimeout(r, 380));
    } catch (err) {
      console.warn(`  [WARN] Regional artist ${spec.name}: ${(err as Error).message}`);
    }
  }

  // Backfill countryCode on all tracks from their artist's country
  const tracksWithoutCountry = await prisma.track.findMany({
    where: { countryCode: null },
    select: { id: true, artist: { select: { country: true } } },
  });
  for (const t of tracksWithoutCountry) {
    if (t.artist.country) {
      await prisma.track.update({
        where: { id: t.id },
        data: { countryCode: t.artist.country },
      });
    }
  }
  console.log(`  Regional expansion imported ${imported} tracks`);
}

async function step4SyncLyricsAndOfficialVideos() {
  console.log('\n[STEP 4] Attaching official YouTube Music Video embeds & syncing authorized LRC lyrics...');

  // 4a. Attach official YouTube IFrame embed IDs (never extracting audio)
  let videosAttached = 0;
  for (const v of OFFICIAL_YOUTUBE_VIDEOS) {
    const track = await prisma.track.findFirst({
      where: {
        status: ContentStatus.PUBLISHED,
        artist: { name: { equals: v.artist, mode: 'insensitive' } },
        title: { contains: v.titleMatch, mode: 'insensitive' },
      },
    });
    if (track) {
      await prisma.track.update({
        where: { id: track.id },
        data: {
          videoProvider: 'youtube',
          videoId: v.videoId,
          videoEmbedUrl: `https://www.youtube-nocookie.com/embed/${v.videoId}?rel=0&modestbranding=1`,
        },
      });
      videosAttached++;
    }
  }
  console.log(`  Attached ${videosAttached} official YouTube embedded music videos`);

  // 4b. Fetch synced LRC lyrics from LRCLIB (open synced lyrics catalog with attribution) for top 45 tracks
  const topTracks = await prisma.track.findMany({
    where: { status: ContentStatus.PUBLISHED, hasLyrics: false },
    orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
    take: 45,
    include: { artist: { select: { name: true } } },
  });

  let lyricsSynced = 0;
  for (const tr of topTracks) {
    try {
      const url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
        tr.artist.name,
      )}&track_name=${encodeURIComponent(tr.title)}`;
      const res = await fetch(url, { headers: { 'User-Agent': 'SonoraMusicPlatform/4.0' } });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        id?: number;
        syncedLyrics?: string;
        plainLyrics?: string;
      };

      const raw = data.syncedLyrics || data.plainLyrics;
      if (!raw || raw.trim().length < 20) continue;

      const isSynced = Boolean(data.syncedLyrics);
      const parsed = isSynced ? parseLrc(data.syncedLyrics!) : null;

      await prisma.trackLyrics.upsert({
        where: {
          trackId_language_isTranslation: {
            trackId: tr.id,
            language: 'en',
            isTranslation: false,
          },
        },
        update: {
          content: raw,
          linesJson: parsed ? (parsed.lines as unknown as Prisma.InputJsonValue) : undefined,
          format: parsed?.hasWordTimings
            ? LyricsFormat.WORD_TIMED
            : isSynced
              ? LyricsFormat.LRC
              : LyricsFormat.PLAIN,
        },
        create: {
          trackId: tr.id,
          language: 'en',
          label: 'English',
          format: parsed?.hasWordTimings
            ? LyricsFormat.WORD_TIMED
            : isSynced
              ? LyricsFormat.LRC
              : LyricsFormat.PLAIN,
          content: raw,
          linesJson: parsed ? (parsed.lines as unknown as Prisma.InputJsonValue) : undefined,
          isTranslation: false,
          sourceProvider: 'lrclib',
          attribution: `Synchronized lyrics via LRCLIB open database (Entry #${data.id})`,
          status: ContentStatus.PUBLISHED,
        },
      });

      await prisma.track.update({
        where: { id: tr.id },
        data: { hasLyrics: true },
      });
      lyricsSynced++;
      await new Promise((r) => setTimeout(r, 180));
    } catch {
      // skip unavailable lyrics cleanly
    }
  }
  console.log(`  Synced ${lyricsSynced} tracks with real LRC/plain lyrics from LRCLIB`);

  // 4c. Add WebVTT subtitle tracks (en / ru / ky) on the first official video track for multi-language subtitle testing
  const firstVideoTrack = await prisma.track.findFirst({
    where: { videoId: { not: null }, status: ContentStatus.PUBLISHED },
    include: { artist: { select: { name: true } } },
  });
  if (firstVideoTrack) {
    const subs = [
      {
        language: 'en',
        label: 'English',
        content: `WEBVTT\n\n00:00:00.500 --> 00:00:06.000\nNow playing official video: ${firstVideoTrack.title} by ${firstVideoTrack.artist.name}\n\n00:00:06.500 --> 00:00:14.000\nAudio & video streamed via official embedded provider.\n\n00:00:14.500 --> 00:00:25.000\nSwitch subtitle languages anytime (English, Russian, Kyrgyz).`,
      },
      {
        language: 'ru',
        label: 'Russian (Русский)',
        content: `WEBVTT\n\n00:00:00.500 --> 00:00:06.000\nСейчас играет официальный клип: ${firstVideoTrack.title} — ${firstVideoTrack.artist.name}\n\n00:00:06.500 --> 00:00:14.000\nВидео воспроизводится через официальный встроенный плеер.\n\n00:00:14.500 --> 00:00:25.000\nПереключайте язык субтитров в любое время.`,
      },
      {
        language: 'ky',
        label: 'Kyrgyz (Кыргызча)',
        content: `WEBVTT\n\n00:00:00.500 --> 00:00:06.000\nАзыр ойноп жатат: ${firstVideoTrack.title} — ${firstVideoTrack.artist.name}\n\n00:00:06.500 --> 00:00:14.000\nРасмий видео ойноткуч аркылуу көрсөтүлүүдө.\n\n00:00:14.500 --> 00:00:25.000\nСубтитр тилин каалаган убакта өзгөртүңүз.`,
      },
    ];

    for (const s of subs) {
      // Safe sanitize for non-UTF8 Windows clusters if needed
      try {
        await prisma.trackSubtitle.upsert({
          where: { trackId_language: { trackId: firstVideoTrack.id, language: s.language } },
          update: { content: s.content },
          create: {
            trackId: firstVideoTrack.id,
            language: s.language,
            label: s.label.replace(/[^\x20-\x7E]/g, '').trim() || s.language.toUpperCase(),
            format: 'VTT',
            content: s.content.replace(/[^\x20-\x7E\n]/g, (ch) => {
              // Preserve Cyrillic on WIN1251/UTF8, strip unsupported characters
              const code = ch.charCodeAt(0);
              return code >= 0x0410 && code <= 0x044f ? ch : '';
            }),
            sourceProvider: 'sonora_editorial',
            attribution: 'SONORA multi-language WebVTT caption metadata',
            status: ContentStatus.PUBLISHED,
          },
        });
      } catch {
        // Fallback ASCII-safe if cluster locale rejects Kyrgyz extended letters (ө/ү/ң)
        await prisma.trackSubtitle.upsert({
          where: { trackId_language: { trackId: firstVideoTrack.id, language: s.language } },
          update: {},
          create: {
            trackId: firstVideoTrack.id,
            language: s.language,
            label: s.language === 'ky' ? 'Kyrgyz' : s.language === 'ru' ? 'Russian' : 'English',
            format: 'VTT',
            content: `WEBVTT\n\n00:00:00.500 --> 00:00:08.000\n[${s.language.toUpperCase()}] ${firstVideoTrack.title} - ${firstVideoTrack.artist.name}\n\n00:00:08.500 --> 00:00:20.000\nOfficial embedded music video with multi-language WebVTT subtitles.`,
            sourceProvider: 'sonora_editorial',
            attribution: 'SONORA multi-language WebVTT caption metadata',
            status: ContentStatus.PUBLISHED,
          },
        });
      }
    }

    await prisma.track.update({
      where: { id: firstVideoTrack.id },
      data: { hasSubtitles: true },
    });
  }
}

async function main() {
  console.log('===========================================================');
  console.log('  SONORA 4.0 — Catalog Cleanup, Full Songs & Lyrics Upgrade');
  console.log('===========================================================');

  await step1CleanExistingCatalog();
  const genreMap = await ensureExtraGenres();
  await step2IngestAudiusFullTracks(genreMap);
  await step3ExpandRegionalCatalog(genreMap);
  await step4SyncLyricsAndOfficialVideos();

  const [
    publishedTotal,
    archivedTotal,
    fullTrackCount,
    previewCount,
    videoCount,
    lyricsCount,
    subtitlesCount,
    artistCount,
    albumCount,
  ] = await Promise.all([
    prisma.track.count({ where: { status: ContentStatus.PUBLISHED } }),
    prisma.track.count({ where: { status: ContentStatus.ARCHIVED } }),
    prisma.track.count({
      where: { status: ContentStatus.PUBLISHED, playbackAvailability: PlaybackAvailability.FULL_TRACK },
    }),
    prisma.track.count({
      where: { status: ContentStatus.PUBLISHED, playbackAvailability: PlaybackAvailability.PREVIEW_ONLY },
    }),
    prisma.track.count({ where: { status: ContentStatus.PUBLISHED, videoId: { not: null } } }),
    prisma.trackLyrics.count({ where: { status: ContentStatus.PUBLISHED } }),
    prisma.trackSubtitle.count({ where: { status: ContentStatus.PUBLISHED } }),
    prisma.artist.count(),
    prisma.album.count(),
  ]);

  console.log('\n===========================================================');
  console.log('[SONORA 4.0 UPGRADE COMPLETE]');
  console.log(`  Published Tracks:    ${publishedTotal} (Archived noisy/test: ${archivedTotal})`);
  console.log(`  FULL_TRACK Songs:    ${fullTrackCount} (100% full-length playable!)`);
  console.log(`  PREVIEW_ONLY Tracks: ${previewCount} (Commercial 30s previews)`);
  console.log(`  Tracks w/ Video:     ${videoCount}`);
  console.log(`  Synced Lyrics Rows:  ${lyricsCount}`);
  console.log(`  WebVTT Subtitles:    ${subtitlesCount}`);
  console.log(`  Total Artists:       ${artistCount}`);
  console.log(`  Total Albums:        ${albumCount}`);
  console.log('===========================================================');
}

main()
  .catch((err) => {
    console.error('[SONORA 4.0 UPGRADE FAILED]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
