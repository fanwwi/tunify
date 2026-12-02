import 'dotenv/config';
import { PrismaClient, Role, ContentStatus, PlaybackEventType, RoomParticipantRole, StorageProvider } from '@prisma/client';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { InternetArchiveProvider } from '../src/modules/ingestion/providers/internet-archive.provider';
import { JamendoProvider } from '../src/modules/ingestion/providers/jamendo.provider';
import { MusicBrainzProvider } from '../src/modules/ingestion/providers/musicbrainz.provider';
import { IngestionService } from '../src/modules/ingestion/ingestion.service';
import { slugify, generateRoomCode } from '../src/common/utils/slug.util';

const prisma = new PrismaClient();

/**
 * Synthesizes a clean, warm stereo PCM WAV ambient chord progression (~24 seconds)
 * so the local storage HTTP Range streaming endpoint has a real, royalty-free audio asset.
 */
function generateAmbientWavBuffer(durationSeconds = 24, sampleRate = 22050): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = durationSeconds * sampleRate;
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  // Warm ambient chord progression: Am9 -> Fmaj7 -> Cmaj9 -> G6
  const chords = [
    [220.0, 261.63, 329.63, 392.0, 493.88],
    [174.61, 220.0, 261.63, 329.63, 440.0],
    [130.81, 196.0, 246.94, 293.66, 329.63],
    [196.0, 246.94, 293.66, 329.63, 392.0],
  ];

  const chordDur = durationSeconds / chords.length;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / chordDur));
    const localT = t - chordIdx * chordDur;
    const freqs = chords[chordIdx];

    // Smooth fade envelope per chord + overall fade in/out
    const chordEnv =
      Math.min(1, localT / 0.8) * Math.min(1, (chordDur - localT) / 0.8);
    const masterEnv =
      Math.min(1, t / 1.5) * Math.min(1, (durationSeconds - t) / 1.5);
    const lfo = 0.85 + 0.15 * Math.sin(2 * Math.PI * 0.25 * t);

    let sample = 0;
    for (let fIdx = 0; fIdx < freqs.length; fIdx++) {
      const f = freqs[fIdx];
      sample += Math.sin(2 * Math.PI * f * t) * (0.22 / (fIdx * 0.3 + 1));
    }

    const val = Math.max(-1, Math.min(1, sample * chordEnv * masterEnv * lfo * 0.65));
    buffer.writeInt16LE(Math.round(val * 32767), 44 + i * 2);
  }

  return buffer;
}

async function seedUsers() {
  console.log('[SEED] Creating core users (admin, artist, demo listener)...');

  const adminHash = await bcrypt.hash('AdminSonora123!', 12);
  const artistHash = await bcrypt.hash('ArtistSonora123!', 12);
  const demoHash = await bcrypt.hash('DemoSonora123!', 12);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@sonora.app' },
    update: {},
    create: {
      email: 'admin@sonora.app',
      passwordHash: adminHash,
      role: Role.ADMIN,
      emailVerified: true,
      profile: {
        create: {
          username: 'sonora_admin',
          displayName: 'SONORA Editorial',
          bio: 'Platform administration and editorial curation team.',
        },
      },
      preferences: { create: {} },
    },
  });

  const artistUser = await prisma.user.upsert({
    where: { email: 'artist@sonora.app' },
    update: {},
    create: {
      email: 'artist@sonora.app',
      passwordHash: artistHash,
      role: Role.ARTIST,
      emailVerified: true,
      profile: {
        create: {
          username: 'lumina_sound',
          displayName: 'Lumina Soundscapes',
          bio: 'Independent electronic & ambient producer publishing directly on SONORA.',
        },
      },
      preferences: { create: {} },
    },
  });

  const demoUser = await prisma.user.upsert({
    where: { email: 'demo@sonora.app' },
    update: {},
    create: {
      email: 'demo@sonora.app',
      passwordHash: demoHash,
      role: Role.USER,
      emailVerified: true,
      profile: {
        create: {
          username: 'alex_listener',
          displayName: 'Alex Mercer',
          bio: 'Late-night electronic, jazz, and ambient enthusiast.',
          country: 'US',
        },
      },
      preferences: { create: {} },
    },
  });

  return { admin, artistUser, demoUser };
}

async function seedLocalReferenceTrack(artistUserId: string) {
  console.log('[SEED] Preparing local storage reference audio asset (HTTP Range test)...');
  const uploadsDir = path.resolve(__dirname, '../uploads/audio');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const key = 'audio/sonora-nocturne-prelude.wav';
  const filePath = path.resolve(__dirname, '../uploads', key);
  const wavBuf = generateAmbientWavBuffer(24);
  fs.writeFileSync(filePath, wavBuf);

  const apiBase = (process.env.API_PUBLIC_URL || 'http://localhost:4000').replace(/\/$/, '');
  const streamUrl = `${apiBase}/api/storage/stream/${key}`;

  await prisma.storageAsset.upsert({
    where: { key },
    update: { sizeBytes: wavBuf.length, url: streamUrl },
    create: {
      key,
      bucket: 'local',
      provider: StorageProvider.LOCAL,
      mimeType: 'audio/wav',
      sizeBytes: wavBuf.length,
      originalName: 'sonora-nocturne-prelude.wav',
      url: streamUrl,
      uploadedById: artistUserId,
    },
  });

  const artist = await prisma.artist.upsert({
    where: { slug: 'lumina-soundscapes' },
    update: { userId: artistUserId },
    create: {
      userId: artistUserId,
      name: 'Lumina Soundscapes',
      slug: 'lumina-soundscapes',
      bio: 'Independent electronic and ambient composer creating harmonic textures on SONORA Studio.',
      verified: true,
      monthlyListeners: 42800,
      sourceProvider: 'artist_upload',
      sourceId: 'lumina_soundscapes',
    },
  });

  const album = await prisma.album.upsert({
    where: { slug: 'nocturne-studies-ep' },
    update: {},
    create: {
      title: 'Nocturne Studies EP',
      slug: 'nocturne-studies-ep',
      artistId: artist.id,
      releaseDate: new Date('2025-11-15'),
      description: 'Original studio ambient harmonic sketches streamed directly from SONORA storage.',
      status: ContentStatus.PUBLISHED,
      sourceProvider: 'artist_upload',
      sourceId: 'nocturne_studies_ep',
    },
  });

  const ambientGenre = await prisma.genre.upsert({
    where: { name: 'Ambient' },
    update: {},
    create: {
      name: 'Ambient',
      slug: 'ambient',
      color: '#38BDF8',
      description: 'Expansive textures, atmospheric drones, and meditative soundscapes.',
    },
  });

  const track = await prisma.track.upsert({
    where: {
      sourceProvider_sourceId: {
        sourceProvider: 'artist_upload',
        sourceId: 'sonora_nocturne_prelude',
      },
    },
    update: { audioUrl: streamUrl, storageKey: key },
    create: {
      title: 'Nocturne Prelude (Studio Master)',
      slug: 'nocturne-prelude-studio-master',
      artistId: artist.id,
      albumId: album.id,
      duration: 24,
      trackNumber: 1,
      releaseDate: new Date('2025-11-15'),
      audioUrl: streamUrl,
      storageKey: key,
      mimeType: 'audio/wav',
      sourceProvider: 'artist_upload',
      sourceId: 'sonora_nocturne_prelude',
      licenseType: 'CC0 1.0 Public Domain',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      attribution: '"Nocturne Prelude (Studio Master)" by Lumina Soundscapes — Original SONORA Studio Asset (CC0)',
      explicit: false,
      playCount: 15420,
      status: ContentStatus.PUBLISHED,
      bpm: 76,
      energy: 0.24,
      valence: 0.52,
      acousticness: 0.65,
    },
  });

  await prisma.trackGenre.upsert({
    where: { trackId_genreId: { trackId: track.id, genreId: ambientGenre.id } },
    update: {},
    create: { trackId: track.id, genreId: ambientGenre.id },
  });

  return { artist, album, track };
}

async function seedEditorialPlaylists(adminId: string) {
  console.log('[SEED] Creating editorial playlists from ingested catalog...');

  const definitions = [
    {
      title: 'SONORA Midnight Pulse',
      slug: 'sonora-midnight-pulse',
      description: 'Driving synthesizers, modular grooves, and late-night electronic cuts.',
      genres: ['Electronic', 'Synthwave'],
    },
    {
      title: 'Deep Focus Atmosphere',
      slug: 'deep-focus-atmosphere',
      description: 'Ambient soundscapes and dusty lo-fi rhythms crafted for uninterrupted flow.',
      genres: ['Ambient', 'Lo-Fi'],
    },
    {
      title: 'Timeless Classical Masters',
      slug: 'timeless-classical-masters',
      description: 'Public domain and Creative Commons orchestral & solo piano performances.',
      genres: ['Classical'],
    },
    {
      title: 'Late Night Jazz Club',
      slug: 'late-night-jazz-club',
      description: 'Warm horns, acoustic trios, and timeless swing sessions.',
      genres: ['Jazz'],
    },
    {
      title: 'Indie & Acoustic Horizon',
      slug: 'indie-acoustic-horizon',
      description: 'Raw guitars, independent rock, and intimate folk songwriting.',
      genres: ['Rock', 'Folk'],
    },
    {
      title: 'Global Beats & Grooves',
      slug: 'global-beats-grooves',
      description: 'Instrumental hip-hop, dub rhythms, and world percussion.',
      genres: ['Hip-Hop', 'World'],
    },
  ];

  for (const def of definitions) {
    const tracks = await prisma.track.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        genres: { some: { genre: { name: { in: def.genres } } } },
      },
      orderBy: { playCount: 'desc' },
      take: 18,
    });

    if (tracks.length === 0) continue;

    const playlist = await prisma.playlist.upsert({
      where: { slug: def.slug },
      update: {
        coverUrl: tracks[0]?.coverUrl || undefined,
      },
      create: {
        title: def.title,
        slug: def.slug,
        description: def.description,
        coverUrl: tracks[0]?.coverUrl || null,
        ownerId: adminId,
        isPublic: true,
        isEditorial: true,
      },
    });

    for (let i = 0; i < tracks.length; i++) {
      await prisma.playlistTrack.upsert({
        where: { playlistId_trackId: { playlistId: playlist.id, trackId: tracks[i].id } },
        update: { position: i + 1 },
        create: {
          playlistId: playlist.id,
          trackId: tracks[i].id,
          position: i + 1,
          addedById: adminId,
        },
      });
    }
  }
}

async function seedDemoUserActivity(demoUserId: string) {
  console.log('[SEED] Seeding realistic listening history, likes, follows, and social room...');

  const tracks = await prisma.track.findMany({
    where: { status: ContentStatus.PUBLISHED },
    include: { artist: true, genres: { include: { genre: true } } },
    orderBy: { playCount: 'desc' },
    take: 40,
  });

  if (tracks.length === 0) return;

  // Like 12 tracks
  for (const t of tracks.slice(0, 12)) {
    await prisma.likedTrack.upsert({
      where: { userId_trackId: { userId: demoUserId, trackId: t.id } },
      update: {},
      create: { userId: demoUserId, trackId: t.id },
    });
  }

  // Follow top 6 distinct artists
  const artistIds = Array.from(new Set(tracks.map((t) => t.artistId))).slice(0, 6);
  for (const artistId of artistIds) {
    await prisma.artistFollower.upsert({
      where: { userId_artistId: { userId: demoUserId, artistId } },
      update: {},
      create: { userId: demoUserId, artistId },
    });
  }

  // Add 25 listening history entries spread over the last 14 days
  const existingHistory = await prisma.listeningHistory.count({ where: { userId: demoUserId } });
  if (existingHistory === 0) {
    const now = Date.now();
    for (let i = 0; i < Math.min(25, tracks.length); i++) {
      const t = tracks[i % tracks.length];
      const playedAt = new Date(now - i * 9 * 60 * 60 * 1000);
      await prisma.listeningHistory.create({
        data: {
          userId: demoUserId,
          trackId: t.id,
          durationPlayed: Math.max(30, Math.round(t.duration * 0.85)),
          completed: true,
          contextType: i % 2 === 0 ? 'home' : 'playlist',
          playedAt,
        },
      });
      await prisma.playbackEvent.create({
        data: {
          userId: demoUserId,
          trackId: t.id,
          eventType: PlaybackEventType.COMPLETE,
          positionMs: t.duration * 1000,
          createdAt: playedAt,
        },
      });
    }
  }

  // Create personal playlist for demo user
  const personalPl = await prisma.playlist.upsert({
    where: { slug: 'alex-late-night-rotation' },
    update: {},
    create: {
      title: 'Late Night Rotation',
      slug: 'alex-late-night-rotation',
      description: 'My personal favorites for midnight coding and unwinding.',
      coverUrl: tracks[0]?.coverUrl || null,
      ownerId: demoUserId,
      isPublic: true,
      isCollaborative: true,
    },
  });

  for (let i = 0; i < Math.min(8, tracks.length); i++) {
    await prisma.playlistTrack.upsert({
      where: { playlistId_trackId: { playlistId: personalPl.id, trackId: tracks[i].id } },
      update: {},
      create: {
        playlistId: personalPl.id,
        trackId: tracks[i].id,
        position: i + 1,
        addedById: demoUserId,
      },
    });
  }

  // Update demo preferences with favorite genres
  const favGenres = await prisma.genre.findMany({
    where: { name: { in: ['Electronic', 'Ambient', 'Jazz', 'Lo-Fi'] } },
  });
  await prisma.userPreference.upsert({
    where: { userId: demoUserId },
    update: {
      favoriteGenreIds: favGenres.map((g) => g.id),
      favoriteArtistIds: artistIds.slice(0, 4),
      lastTrackId: tracks[0]?.id,
    },
    create: {
      userId: demoUserId,
      favoriteGenreIds: favGenres.map((g) => g.id),
      favoriteArtistIds: artistIds.slice(0, 4),
      lastTrackId: tracks[0]?.id,
    },
  });

  // Create a public social listening room
  const existingRoom = await prisma.listeningRoom.findFirst({
    where: { hostId: demoUserId },
  });
  if (!existingRoom && tracks.length >= 4) {
    const room = await prisma.listeningRoom.create({
      data: {
        name: 'Midnight Vinyl & Synth Lounge',
        code: generateRoomCode(),
        description: 'Open collaborative listening room featuring ambient, electronic, and jazz gems.',
        hostId: demoUserId,
        isPublic: true,
        allowGuestControls: true,
        currentTrackId: tracks[0].id,
        isPlaying: false,
        playbackPositionMs: 0,
      },
    });

    await prisma.roomParticipant.create({
      data: {
        roomId: room.id,
        userId: demoUserId,
        role: RoomParticipantRole.HOST,
        isOnline: false,
      },
    });

    for (let i = 1; i <= 5 && i < tracks.length; i++) {
      await prisma.roomQueueItem.create({
        data: {
          roomId: room.id,
          trackId: tracks[i].id,
          addedById: demoUserId,
          position: i,
        },
      });
    }
  }
}

async function verifySampleAudioStreams() {
  const sample = await prisma.track.findMany({
    where: { sourceProvider: 'internet_archive' },
    take: 5,
    select: { id: true, title: true, audioUrl: true },
  });

  let reachable = 0;
  for (const t of sample) {
    try {
      const res = await fetch(t.audioUrl, { method: 'HEAD', redirect: 'follow' });
      if (res.ok || res.status === 206) {
        reachable++;
        console.log(`[VERIFY] OK (${res.status}) "${t.title}" -> ${t.audioUrl.slice(0, 80)}...`);
      } else {
        console.warn(`[VERIFY] HTTP ${res.status} for "${t.title}"`);
      }
    } catch (err) {
      console.warn(`[VERIFY] Failed HEAD for "${t.title}": ${(err as Error).message}`);
    }
  }
  console.log(`[VERIFY] ${reachable}/${sample.length} sampled remote audio streams verified reachable.`);
}

async function main() {
  console.log('===============================================');
  console.log('  SONORA — Automated Database Seed & Ingestion ');
  console.log('===============================================');

  const { admin, artistUser, demoUser } = await seedUsers();

  // Run real external ingestion pipeline (Internet Archive + Jamendo if configured)
  const iaProvider = new InternetArchiveProvider();
  const jamendoProvider = new JamendoProvider();
  const mbProvider = new MusicBrainzProvider();
  const ingestionService = new IngestionService(
    prisma as never,
    iaProvider,
    jamendoProvider,
    mbProvider,
  );

  const existingTrackCount = await prisma.track.count();
  if (existingTrackCount < 200) {
    console.log(`[SEED] Current catalog has ${existingTrackCount} tracks. Running ingestion targeting 230+ licensed tracks...`);
    const jobs = await ingestionService.runIngestion({ limit: 240 });
    for (const j of jobs) {
      console.log(`[SEED] Ingestion Job ${j.id}: ${j.status} — ${j.logSummary}`);
    }
  } else {
    console.log(`[SEED] Catalog already populated with ${existingTrackCount} tracks — ensuring music sources...`);
    await ingestionService.ensureMusicSources();
  }

  await seedLocalReferenceTrack(artistUser.id);
  await seedEditorialPlaylists(admin.id);
  await seedDemoUserActivity(demoUser.id);
  await verifySampleAudioStreams();

  const [trackCount, artistCount, albumCount, genreCount, playlistCount] = await Promise.all([
    prisma.track.count(),
    prisma.artist.count(),
    prisma.album.count(),
    prisma.genre.count(),
    prisma.playlist.count(),
  ]);

  console.log('===============================================');
  console.log(`[SEED COMPLETE] Tracks: ${trackCount} | Artists: ${artistCount} | Albums: ${albumCount} | Genres: ${genreCount} | Playlists: ${playlistCount}`);
  console.log('Demo Accounts:');
  console.log('  Admin:  admin@sonora.app  / AdminSonora123!');
  console.log('  Artist: artist@sonora.app / ArtistSonora123!');
  console.log('  User:   demo@sonora.app   / DemoSonora123!');
  console.log('===============================================');
}

main()
  .catch((err) => {
    console.error('[SEED ERROR]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
