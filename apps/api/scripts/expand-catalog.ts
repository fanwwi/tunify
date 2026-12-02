import 'dotenv/config';
import { PrismaClient, ContentStatus, IngestionStatus, Prisma } from '@prisma/client';
import { ITunesCatalogProvider } from '../src/modules/ingestion/providers/itunes-catalog.provider';
import { SpotifyMetadataProvider } from '../src/modules/ingestion/providers/spotify-metadata.provider';
import { slugify } from '../src/common/utils/slug.util';

const prisma = new PrismaClient();

const REQUIRED_GENRES: Array<{
  name: string;
  color: string;
  description: string;
  bpm: number;
  energy: number;
  valence: number;
  acousticness: number;
}> = [
  { name: 'Hip-Hop', color: '#10B981', description: 'Modern hip-hop, iconic lyricism, and heavy 808 production.', bpm: 96, energy: 0.74, valence: 0.56, acousticness: 0.16 },
  { name: 'Rap', color: '#F97316', description: 'Trap anthems, hard-hitting flows, and Atlanta-to-Toronto waves.', bpm: 132, energy: 0.82, valence: 0.5, acousticness: 0.1 },
  { name: 'R&B', color: '#EC4899', description: 'Velvet vocals, nocturnal synths, and contemporary soul grooves.', bpm: 92, energy: 0.54, valence: 0.48, acousticness: 0.34 },
  { name: 'Pop', color: '#F43F5E', description: 'Chart-defining hooks, dark pop cinema, and global icons.', bpm: 116, energy: 0.72, valence: 0.64, acousticness: 0.24 },
  { name: 'Indie', color: '#6366F1', description: 'Dreamy guitars, bedroom production, and atmospheric songwriting.', bpm: 108, energy: 0.52, valence: 0.44, acousticness: 0.48 },
  { name: 'Alternative', color: '#8B5CF6', description: 'Moody alt-rock, post-punk revival, and genre-bending soundscapes.', bpm: 114, energy: 0.64, valence: 0.4, acousticness: 0.28 },
  { name: 'Rock', color: '#EF4444', description: 'Classic riffs, modern garage rock, and arena-sized guitars.', bpm: 126, energy: 0.84, valence: 0.58, acousticness: 0.18 },
  { name: 'Electronic', color: '#A78BFA', description: 'Synthesizers, modular rhythms, and nocturnal club architecture.', bpm: 124, energy: 0.78, valence: 0.58, acousticness: 0.12 },
  { name: 'Jazz', color: '#EAB308', description: 'Timeless crooners, warm brass, late-night trios, and swing.', bpm: 106, energy: 0.46, valence: 0.62, acousticness: 0.8 },
  { name: 'Classical', color: '#F59E0B', description: 'Orchestral masterworks, chamber pieces, and solo piano repertoire.', bpm: 90, energy: 0.34, valence: 0.46, acousticness: 0.94 },
  { name: 'Ambient', color: '#38BDF8', description: 'Expansive textures, atmospheric drones, and meditative soundscapes.', bpm: 78, energy: 0.24, valence: 0.42, acousticness: 0.58 },
  { name: 'Soul', color: '#D946EF', description: 'Warm neo-soul harmonies, expressive vocals, and timeless groove.', bpm: 88, energy: 0.48, valence: 0.56, acousticness: 0.54 },
];

// Deduplicated list of all 30 prioritized international artists
const PRIORITY_ARTISTS: Array<{
  name: string;
  genres: string[];
  bio: string;
  country: string;
  popularity: number;
}> = [
  { name: 'Drake', genres: ['Hip-Hop', 'Rap', 'R&B'], country: 'CA', popularity: 98, bio: 'Canadian rapper, singer, and songwriter whose blend of introspective R&B and arena-scale hip-hop reshaped modern streaming culture.' },
  { name: 'Chase Atlantic', genres: ['Alternative', 'R&B', 'Indie'], country: 'AU', popularity: 88, bio: 'Australian alternative R&B trio known for dark nocturnal production, saxophone accents, and cinematic synth textures.' },
  { name: 'The Neighbourhood', genres: ['Alternative', 'Indie', 'Rock'], country: 'US', popularity: 90, bio: 'California alternative rock band celebrated for monochrome aesthetics, atmospheric guitars, and brooding pop melodies.' },
  { name: 'The Weeknd', genres: ['R&B', 'Pop', 'Electronic'], country: 'CA', popularity: 99, bio: 'Grammy-winning Canadian vocalist and producer blending dark 1980s synth-pop with moody contemporary R&B.' },
  { name: 'Travis Scott', genres: ['Hip-Hop', 'Rap'], country: 'US', popularity: 95, bio: 'Houston rapper and visionary producer recognized for psychedelic trap soundscapes and immersive live albums.' },
  { name: 'Kendrick Lamar', genres: ['Hip-Hop', 'Rap'], country: 'US', popularity: 96, bio: 'Pulitzer Prize-winning Compton lyricist widely acclaimed for conceptual albums fusing jazz, funk, and West Coast hip-hop.' },
  { name: 'Frank Ocean', genres: ['R&B', 'Soul', 'Alternative'], country: 'US', popularity: 92, bio: 'American singer-songwriter celebrated for avant-garde R&B storytelling, minimal arrangements, and emotional depth.' },
  { name: 'Arctic Monkeys', genres: ['Indie', 'Rock', 'Alternative'], country: 'GB', popularity: 93, bio: 'Sheffield rock band evolving from razor-sharp indie garage anthems to sleek, nocturnal lounge-rock elegance.' },
  { name: 'Lana Del Rey', genres: ['Alternative', 'Pop', 'Indie'], country: 'US', popularity: 94, bio: 'American singer-songwriter known for cinematic orchestral pop, vintage Americana imagery, and melancholic lyricism.' },
  { name: 'Billie Eilish', genres: ['Pop', 'Alternative'], country: 'US', popularity: 96, bio: 'Multi-Grammy and Academy Award-winning artist crafting whispered dark pop, minimalist basslines, and haunting ballads.' },
  { name: 'Tyler, The Creator', genres: ['Hip-Hop', 'Rap', 'Soul'], country: 'US', popularity: 92, bio: 'California rapper, producer, and polymath blending lush neo-soul chords with fearless hip-hop experimentation.' },
  { name: 'Kanye West', genres: ['Hip-Hop', 'Rap'], country: 'US', popularity: 95, bio: 'Influential Chicago producer and rapper whose discography spans chipmunk-soul sampling, synth-pop, and maximalist hip-hop.' },
  { name: 'SZA', genres: ['R&B', 'Soul', 'Pop'], country: 'US', popularity: 95, bio: 'Grammy-winning neo-soul and alternative R&B vocalist admired for candid lyricism and lush, genre-fluid production.' },
  { name: 'Post Malone', genres: ['Pop', 'Hip-Hop', 'Rock'], country: 'US', popularity: 94, bio: 'Genre-crossing vocalist and songwriter uniting melodic hip-hop, acoustic hooks, and stadium pop.' },
  { name: 'Playboi Carti', genres: ['Rap', 'Hip-Hop'], country: 'US', popularity: 91, bio: 'Atlanta vanguard rapper pioneering high-energy punk-inflected trap and hypnotic minimalist vocal cadences.' },
  { name: 'Don Toliver', genres: ['Hip-Hop', 'Rap', 'R&B'], country: 'US', popularity: 89, bio: 'Houston vocalist and rapper recognized for soaring melodic hooks over psychedelic bass-heavy production.' },
  { name: 'Frank Sinatra', genres: ['Jazz', 'Pop'], country: 'US', popularity: 89, bio: 'Iconic 20th-century American vocalist and big-band crooner whose timeless jazz standards defined vocal phrasing.' },
  { name: 'Rihanna', genres: ['Pop', 'R&B'], country: 'BB', popularity: 95, bio: 'Barbadian global icon whose catalog bridges Caribbean rhythms, electro-pop anthems, and sultry alternative R&B.' },
  { name: 'Taylor Swift', genres: ['Pop', 'Indie', 'Alternative'], country: 'US', popularity: 99, bio: 'Prolific American singer-songwriter celebrated for narrative songwriting across synth-pop, indie folk, and stadium rock.' },
  { name: 'Olivia Rodrigo', genres: ['Pop', 'Rock', 'Alternative'], country: 'US', popularity: 92, bio: 'Grammy-winning songwriter pairing raw pop-punk guitars with intimate piano confessionals.' },
  { name: 'Radiohead', genres: ['Alternative', 'Rock', 'Electronic'], country: 'GB', popularity: 91, bio: 'British art-rock pioneers renowned for intricate electronic experimentation, orchestral tension, and emotional resonance.' },
  { name: 'Cigarettes After Sex', genres: ['Indie', 'Ambient', 'Alternative'], country: 'US', popularity: 90, bio: 'Dream-pop band crafting slow-burning, reverb-drenched monochrome ballads ideal for midnight listening.' },
  { name: 'Joji', genres: ['R&B', 'Indie', 'Electronic'], country: 'JP', popularity: 89, bio: 'Japanese singer-songwriter and producer blending lo-fi melancholia, trip-hop textures, and soaring falsetto.' },
  { name: 'Daniel Caesar', genres: ['R&B', 'Soul'], country: 'CA', popularity: 87, bio: 'Toronto R&B and neo-soul artist rooted in warm gospel harmonies, acoustic guitars, and intimate vocals.' },
  { name: 'Metro Boomin', genres: ['Hip-Hop', 'Rap'], country: 'US', popularity: 92, bio: 'Acclaimed St. Louis record producer architecting cinematic, ominous trap symphonies for modern hip-hop.' },
  { name: 'Future', genres: ['Rap', 'Hip-Hop'], country: 'US', popularity: 93, bio: 'Atlanta trap pioneer celebrated for hypnotic vocal melodies, moody beats, and prolific collaborative projects.' },
  { name: 'A$AP Rocky', genres: ['Hip-Hop', 'Rap'], country: 'US', popularity: 90, bio: 'Harlem rapper and creative director uniting cloud-rap haze, Southern screw influences, and avant-garde production.' },
  { name: '21 Savage', genres: ['Rap', 'Hip-Hop'], country: 'US', popularity: 92, bio: 'Atlanta-raised rapper distinguished by deadpan delivery, razor-sharp minimalism, and dark cinematic beats.' },
  { name: 'XXXTentacion', genres: ['Hip-Hop', 'Alternative', 'Rap'], country: 'US', popularity: 91, bio: 'Florida artist whose raw, genre-blurring catalog spanned lo-fi acoustic emo, punk energy, and melodic rap.' },
  { name: 'Mac Miller', genres: ['Hip-Hop', 'Soul', 'Jazz'], country: 'US', popularity: 90, bio: 'Beloved Pittsburgh rapper, producer, and multi-instrumentalist praised for warm jazz-rap and vulnerable artistry.' },
];

const MOOD_COLLECTIONS: Array<{
  mood: string;
  title: string;
  slug: string;
  description: string;
  preferredArtists: string[];
  preferredGenres: string[];
}> = [
  {
    mood: 'Late Night',
    title: 'Late Night Frequencies',
    slug: 'mood-late-night',
    description: 'Velvet R&B, atmospheric alt-pop, and nocturnal synth grooves for 2 AM.',
    preferredArtists: ['The Weeknd', 'Chase Atlantic', 'Frank Ocean', 'SZA', 'Don Toliver', 'Joji'],
    preferredGenres: ['R&B', 'Electronic', 'Ambient'],
  },
  {
    mood: 'Dark Academia',
    title: 'Dark Academia Study',
    slug: 'mood-dark-academia',
    description: 'Brooding chamber classical, orchestral melancholy, and poetic indie.',
    preferredArtists: ['Lana Del Rey', 'Radiohead', 'Cigarettes After Sex', 'Arctic Monkeys'],
    preferredGenres: ['Classical', 'Alternative', 'Indie'],
  },
  {
    mood: 'Midnight Drive',
    title: 'Midnight Drive',
    slug: 'mood-midnight-drive',
    description: 'City lights, highway synth pulses, and sleek nocturnal basslines.',
    preferredArtists: ['The Weeknd', 'The Neighbourhood', 'Chase Atlantic', 'Travis Scott', 'Metro Boomin', 'Don Toliver'],
    preferredGenres: ['Electronic', 'Synthwave', 'R&B'],
  },
  {
    mood: 'Melancholy',
    title: 'Velvet Melancholy',
    slug: 'mood-melancholy',
    description: 'Slow-burning ballads, soft reverb, and bittersweet late-evening reflections.',
    preferredArtists: ['Billie Eilish', 'Cigarettes After Sex', 'Joji', 'Frank Ocean', 'Lana Del Rey', 'XXXTentacion'],
    preferredGenres: ['Indie', 'Alternative', 'Ambient'],
  },
  {
    mood: 'Focus',
    title: 'Deep Focus Flow',
    slug: 'mood-focus',
    description: 'Instrumental soundscapes, minimalist electronic, and calm classical textures.',
    preferredArtists: ['Radiohead', 'Mac Miller'],
    preferredGenres: ['Ambient', 'Classical', 'Electronic', 'Lo-Fi'],
  },
  {
    mood: 'Study',
    title: 'Quiet Hours Study',
    slug: 'mood-study',
    description: 'Warm jazz trios, solo piano, and dusty lo-fi beats for effortless concentration.',
    preferredArtists: ['Frank Sinatra', 'Daniel Caesar', 'Mac Miller'],
    preferredGenres: ['Lo-Fi', 'Jazz', 'Classical', 'Ambient'],
  },
  {
    mood: 'Chill',
    title: 'Effortless Chill',
    slug: 'mood-chill',
    description: 'Laid-back soul, smooth R&B, and sun-faded acoustic warmth.',
    preferredArtists: ['Daniel Caesar', 'Frank Ocean', 'SZA', 'Mac Miller', 'Tyler, The Creator', 'Post Malone'],
    preferredGenres: ['Soul', 'R&B', 'Jazz', 'Folk'],
  },
  {
    mood: 'Energy',
    title: 'High Voltage Energy',
    slug: 'mood-energy',
    description: 'Arena trap, kinetic guitars, and adrenaline-charged rhythms.',
    preferredArtists: ['Travis Scott', 'Playboi Carti', 'Future', '21 Savage', 'Kendrick Lamar', 'Drake', 'Kanye West'],
    preferredGenres: ['Rap', 'Hip-Hop', 'Rock', 'Electronic'],
  },
  {
    mood: 'Dreamy',
    title: 'Dreamy Haze',
    slug: 'mood-dreamy',
    description: 'Floating dream-pop, shimmering synths, and weightless harmonies.',
    preferredArtists: ['Cigarettes After Sex', 'The Neighbourhood', 'Lana Del Rey', 'Billie Eilish', 'A$AP Rocky'],
    preferredGenres: ['Indie', 'Ambient', 'Pop'],
  },
  {
    mood: 'Underground',
    title: 'Underground & Independent',
    slug: 'mood-underground',
    description: 'Full-length Creative Commons gems and boundary-pushing alternative cuts.',
    preferredArtists: ['Playboi Carti', 'A$AP Rocky', 'Tyler, The Creator', 'Radiohead'],
    preferredGenres: ['Electronic', 'Alternative', 'Hip-Hop', 'Rock'],
  },
];

async function ensureGenres() {
  const map = new Map<string, string>();
  for (const g of REQUIRED_GENRES) {
    const row = await prisma.genre.upsert({
      where: { name: g.name },
      update: { color: g.color, description: g.description },
      create: {
        name: g.name,
        slug: slugify(g.name),
        color: g.color,
        description: g.description,
      },
    });
    map.set(g.name.toLowerCase(), row.id);
  }
  const all = await prisma.genre.findMany();
  for (const g of all) map.set(g.name.toLowerCase(), g.id);
  return map;
}

async function main() {
  console.log('==========================================================');
  console.log('  SONORA 3.0 — Global Music Catalog & Mood Expansion      ');
  console.log('==========================================================');

  const itunes = new ITunesCatalogProvider();
  const spotify = new SpotifyMetadataProvider();
  const genreMap = await ensureGenres();

  // Register MusicSources
  const itunesSource = await prisma.musicSource.upsert({
    where: { providerKey: 'apple_itunes' },
    update: { isEnabled: true },
    create: {
      name: 'Apple iTunes Catalog (Metadata + Official 30s Previews)',
      providerKey: 'apple_itunes',
      apiBaseUrl: 'https://itunes.apple.com',
      isEnabled: true,
      attributionTemplate: '"{title}" by {artist} via Apple iTunes Catalog (Official 30s Preview)',
      licenseDefault: 'Commercial Metadata + Authorized 30s Preview',
    },
  });

  await prisma.musicSource.upsert({
    where: { providerKey: 'spotify_metadata' },
    update: { isEnabled: spotify.isConfigured() },
    create: {
      name: 'Spotify Web API (Metadata & External Links Only)',
      providerKey: 'spotify_metadata',
      apiBaseUrl: 'https://api.spotify.com/v1',
      isEnabled: spotify.isConfigured(),
      attributionTemplate: 'Metadata provided by Spotify Web API (external streaming only)',
      licenseDefault: 'Spotify Developer Metadata Terms',
    },
  });

  const job = await prisma.ingestionJob.create({
    data: {
      sourceId: itunesSource.id,
      status: IngestionStatus.RUNNING,
    },
  });

  let imported = 0;
  let updated = 0;
  let failed = 0;

  for (const spec of PRIORITY_ARTISTS) {
    try {
      console.log(`[EXPAND] Fetching verified catalog for ${spec.name}...`);
      const catalog = await itunes.fetchArtistCatalog(spec.name, spec.genres[0], 18);
      if (!catalog) {
        failed++;
        continue;
      }

      // Optional Spotify metadata enrichment when credentials configured
      const spMeta = await spotify.lookupArtistMetadata(spec.name).catch(() => null);

      const externalUrls: Record<string, string> = {};
      if (catalog.artistExternalUrl) externalUrls.appleMusic = catalog.artistExternalUrl;
      if (spMeta?.spotifyUrl) externalUrls.spotify = spMeta.spotifyUrl;
      else externalUrls.spotifySearch = `https://open.spotify.com/search/${encodeURIComponent(spec.name)}`;

      // Upsert Artist (deduplicate cleanly by sourceProvider+sourceId OR exact name)
      let artist = await prisma.artist.findFirst({
        where: {
          OR: [
            { sourceProvider: 'apple_itunes', sourceId: catalog.artistSourceId },
            { name: { equals: spec.name, mode: 'insensitive' } },
          ],
        },
      });

      const artistImage = spMeta?.imageUrl || catalog.artistImageUrl || null;
      if (!artist) {
        const baseSlug = slugify(spec.name);
        const slugTaken = await prisma.artist.findUnique({ where: { slug: baseSlug } });
        artist = await prisma.artist.create({
          data: {
            name: spec.name,
            slug: slugTaken ? slugify(spec.name, true) : baseSlug,
            bio: spec.bio,
            country: spec.country,
            imageUrl: artistImage,
            coverUrl: catalog.albums[0]?.coverUrl || artistImage,
            verified: true,
            monthlyListeners: spMeta?.followers ?? 0, // Never fabricate monthly listeners!
            popularity: spMeta?.popularity ?? spec.popularity,
            genres: spec.genres,
            externalUrls: externalUrls as Prisma.InputJsonValue,
            sourceProvider: 'apple_itunes',
            sourceId: catalog.artistSourceId,
          },
        });
      } else {
        artist = await prisma.artist.update({
          where: { id: artist.id },
          data: {
            bio: spec.bio,
            country: spec.country,
            imageUrl: artistImage || artist.imageUrl,
            coverUrl: catalog.albums[0]?.coverUrl || artist.coverUrl,
            verified: true,
            popularity: spMeta?.popularity ?? spec.popularity,
            genres: spec.genres,
            externalUrls: externalUrls as Prisma.InputJsonValue,
          },
        });
      }

      // Upsert Albums
      const albumIdMap = new Map<string, string>();
      for (let aIdx = 0; aIdx < catalog.albums.length; aIdx++) {
        const al = catalog.albums[aIdx];
        const albumExternal: Record<string, string> = {};
        if (al.externalUrl) albumExternal.appleMusic = al.externalUrl;
        albumExternal.spotifySearch = `https://open.spotify.com/search/${encodeURIComponent(`${spec.name} ${al.title}`)}`;

        let album = await prisma.album.findUnique({
          where: {
            sourceProvider_sourceId: {
              sourceProvider: 'apple_itunes',
              sourceId: al.sourceId,
            },
          },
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
              popularity: Math.max(40, spec.popularity - aIdx * 2),
              externalUrls: albumExternal as Prisma.InputJsonValue,
              status: ContentStatus.PUBLISHED,
              sourceProvider: 'apple_itunes',
              sourceId: al.sourceId,
            },
          });
        }
        albumIdMap.set(al.sourceId, album.id);
      }

      // Upsert Tracks
      const genreProfile =
        REQUIRED_GENRES.find((g) => g.name.toLowerCase() === spec.genres[0].toLowerCase()) ||
        REQUIRED_GENRES[0];

      for (const tr of catalog.tracks) {
        const albumId = tr.albumSourceId ? albumIdMap.get(tr.albumSourceId) ?? null : null;
        const trackExt: Record<string, string> = {};
        if (tr.externalUrl) trackExt.appleMusic = tr.externalUrl;
        trackExt.spotifySearch = `https://open.spotify.com/search/${encodeURIComponent(`${spec.name} ${tr.title}`)}`;

        const existingTrack = await prisma.track.findUnique({
          where: {
            sourceProvider_sourceId: {
              sourceProvider: 'apple_itunes',
              sourceId: tr.sourceId,
            },
          },
        });

        let trackId: string;
        if (existingTrack) {
          await prisma.track.update({
            where: { id: existingTrack.id },
            data: {
              previewUrl: tr.previewUrl ?? existingTrack.previewUrl,
              audioUrl: tr.previewUrl ?? existingTrack.audioUrl,
              playbackAvailability: tr.playbackAvailability,
              coverUrl: tr.coverUrl ?? existingTrack.coverUrl,
              popularity: tr.popularity,
              externalUrls: trackExt as Prisma.InputJsonValue,
            },
          });
          trackId = existingTrack.id;
          updated++;
        } else {
          const created = await prisma.track.create({
            data: {
              title: tr.title,
              slug: slugify(`${tr.title}-${spec.name}`, true),
              artistId: artist.id,
              albumId,
              duration: tr.duration,
              trackNumber: tr.trackNumber,
              releaseDate: tr.releaseDate,
              coverUrl: tr.coverUrl || artist.imageUrl,
              audioUrl: tr.previewUrl ?? null,
              previewUrl: tr.previewUrl ?? null,
              playbackAvailability: tr.playbackAvailability,
              externalUrls: trackExt as Prisma.InputJsonValue,
              popularity: tr.popularity,
              mimeType: tr.previewUrl ? 'audio/mp4' : 'application/octet-stream',
              sourceProvider: 'apple_itunes',
              sourceId: tr.sourceId,
              licenseType: tr.previewUrl
                ? 'Authorized 30s Preview & Metadata (Apple iTunes)'
                : 'Catalog Metadata Only (Apple iTunes)',
              licenseUrl: 'https://www.apple.com/legal/internet-services/itunes/',
              attribution: tr.attribution,
              explicit: tr.explicit,
              playCount: 0, // Real SONORA play counts only — never fabricated!
              status: ContentStatus.PUBLISHED,
              bpm: genreProfile.bpm,
              energy: genreProfile.energy,
              valence: genreProfile.valence,
              acousticness: genreProfile.acousticness,
            },
          });
          trackId = created.id;
          imported++;
        }

        // Attach genres
        const trackGenreNames = Array.from(new Set([tr.genre, ...spec.genres.slice(0, 2)]));
        for (const gn of trackGenreNames) {
          const gId = genreMap.get(gn.toLowerCase());
          if (!gId) continue;
          await prisma.trackGenre.upsert({
            where: { trackId_genreId: { trackId, genreId: gId } },
            update: {},
            create: { trackId, genreId: gId },
          });
        }
      }

      console.log(
        `  -> ${artist.name}: ${catalog.albums.length} albums/singles, ${catalog.tracks.length} tracks`,
      );
      // Respect Apple iTunes public API rate limits cleanly
      await new Promise((r) => setTimeout(r, 450));
    } catch (err) {
      failed++;
      console.warn(`  [WARN] Failed artist ${spec.name}: ${(err as Error).message}`);
    }
  }

  // Create/Update all 10 Mood Collections as real Editorial Playlists
  const admin = await prisma.user.findUnique({ where: { email: 'admin@sonora.app' } });
  if (admin) {
    console.log('[EXPAND] Building 10 Mood-Based Editorial Playlists...');
    for (const mc of MOOD_COLLECTIONS) {
      const artistTracks = await prisma.track.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          artist: { name: { in: mc.preferredArtists } },
        },
        orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
        take: 14,
      });

      const genreTracks = await prisma.track.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          genres: { some: { genre: { name: { in: mc.preferredGenres } } } },
          id: { notIn: artistTracks.map((t) => t.id) },
        },
        orderBy: [{ playCount: 'desc' }, { popularity: 'desc' }],
        take: 10,
      });

      // Interleave commercial previews + full-stream CC tracks cleanly
      const selected = [...artistTracks.slice(0, 10), ...genreTracks.slice(0, 8)];
      if (selected.length === 0) continue;

      const pl = await prisma.playlist.upsert({
        where: { slug: mc.slug },
        update: {
          title: mc.title,
          description: mc.description,
          mood: mc.mood,
          coverUrl: selected[0]?.coverUrl || undefined,
          isEditorial: true,
          isPublic: true,
        },
        create: {
          title: mc.title,
          slug: mc.slug,
          description: mc.description,
          mood: mc.mood,
          coverUrl: selected[0]?.coverUrl || null,
          ownerId: admin.id,
          isEditorial: true,
          isPublic: true,
        },
      });

      for (let i = 0; i < selected.length; i++) {
        await prisma.playlistTrack.upsert({
          where: { playlistId_trackId: { playlistId: pl.id, trackId: selected[i].id } },
          update: { position: i + 1 },
          create: {
            playlistId: pl.id,
            trackId: selected[i].id,
            position: i + 1,
            addedById: admin.id,
          },
        });
      }
    }
  }

  await prisma.ingestionJob.update({
    where: { id: job.id },
    data: {
      status: IngestionStatus.COMPLETED,
      tracksImported: imported,
      tracksUpdated: updated,
      tracksFailed: failed,
      logSummary: `SONORA 3.0 Global Catalog Expansion: imported ${imported} new tracks, updated ${updated}, across 30 priority international artists + 10 mood collections.`,
      completedAt: new Date(),
    },
  });

  await prisma.musicSource.update({
    where: { id: itunesSource.id },
    data: { lastSyncAt: new Date() },
  });

  const [totalTracks, fullStreamTracks, previewTracks, totalArtists, totalAlbums, totalGenres, totalPlaylists] =
    await Promise.all([
      prisma.track.count(),
      prisma.track.count({ where: { playbackAvailability: 'FULL_STREAM' } }),
      prisma.track.count({ where: { playbackAvailability: 'PREVIEW_ONLY' } }),
      prisma.artist.count(),
      prisma.album.count(),
      prisma.genre.count(),
      prisma.playlist.count(),
    ]);

  console.log('==========================================================');
  console.log(`[EXPANSION COMPLETE]`);
  console.log(`  Total Tracks:    ${totalTracks} (${fullStreamTracks} Full Stream | ${previewTracks} Official 30s Previews)`);
  console.log(`  Total Artists:   ${totalArtists}`);
  console.log(`  Total Albums:    ${totalAlbums}`);
  console.log(`  Total Genres:    ${totalGenres}`);
  console.log(`  Total Playlists: ${totalPlaylists}`);
  console.log('==========================================================');
}

main()
  .catch((err) => {
    console.error('[EXPAND ERROR]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
