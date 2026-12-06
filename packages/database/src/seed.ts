import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { prisma, ensureDatabaseExtensions } from './index.js';
import { synthesizeWavBuffer, generateArtworkSvg, type SynthTrackSpec } from './audio-synth.js';
import { slugify } from '@sonora/shared';

const MONOREPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const rootEnvPath = path.join(MONOREPO_ROOT, '.env');
if (fsSync.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
dotenv.config();

async function hashBetterAuthPassword(password: string): Promise<string> {
  // Better Auth uses scrypt with 16-byte random hex salt + ':' + 64-byte derived key hex
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 16, p: 1, maxmem: 128 * 1024 * 1024 }, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
  return `${salt}:${key.toString('hex')}`;
}

function buildEmbedding(
  energy: number,
  valence: number,
  danceability: number,
  acousticness: number,
  bpm: number,
  genreIdx: number
): number[] {
  const vec = new Array<number>(16).fill(0);
  vec[0] = Number(energy.toFixed(4));
  vec[1] = Number(valence.toFixed(4));
  vec[2] = Number(danceability.toFixed(4));
  vec[3] = Number(acousticness.toFixed(4));
  vec[4] = Number(Math.min(1, bpm / 200).toFixed(4));
  vec[5 + (genreIdx % 11)] = 0.85;
  return vec;
}

async function main() {
  console.log('Ensuring PostgreSQL extensions...');
  const ext = await ensureDatabaseExtensions(prisma);
  console.log('Extensions:', ext);

  const rawStorageDir = process.env.STORAGE_LOCAL_DIR || './storage';
  const storageDir = path.isAbsolute(rawStorageDir)
    ? rawStorageDir
    : path.resolve(MONOREPO_ROOT, rawStorageDir);
  const tracksDir = path.join(storageDir, 'tracks');
  const artworkDir = path.join(storageDir, 'artwork');
  const podcastsDir = path.join(storageDir, 'podcasts');
  await fs.mkdir(tracksDir, { recursive: true });
  await fs.mkdir(artworkDir, { recursive: true });
  await fs.mkdir(podcastsDir, { recursive: true });

  // Clean existing seedable records in dependency order if re-seeding
  const existingTracks = await prisma.track.count();
  if (existingTracks > 0) {
    console.log(`Database already has ${existingTracks} tracks. Refreshing audio files & ensuring base users...`);
  }

  // 1. Seed Users
  const usersSpec = [
    {
      email: 'admin@sonora.local',
      name: 'Elena Vance (Admin)',
      username: 'elena_admin',
      role: 'ADMIN' as const,
      password: 'Admin1234!',
      bio: 'Platform architect and music curator at Sonora.',
      tier: 'PREMIUM_YEARLY' as const,
    },
    {
      email: 'alex@sonora.local',
      name: 'Alex Rivera',
      username: 'alex_r',
      role: 'USER' as const,
      password: 'User1234!',
      bio: 'Late night synthwave & ambient explorer.',
      tier: 'PREMIUM_MONTHLY' as const,
    },
    {
      email: 'maya@sonora.local',
      name: 'Maya Chen',
      username: 'maya_c',
      role: 'USER' as const,
      password: 'User1234!',
      bio: 'Indie electronic & acoustic playlists.',
      tier: 'FREE' as const,
    },
    {
      email: 'artist@sonora.local',
      name: 'Kaelen Voss',
      username: 'kaelen_voss',
      role: 'ARTIST' as const,
      password: 'Artist1234!',
      bio: 'Electronic producer crafting analog soundscapes.',
      tier: 'PREMIUM_MONTHLY' as const,
    },
  ];

  const userMap = new Map<string, string>();
  for (const u of usersSpec) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    let userId: string;
    if (!existing) {
      const created = await prisma.user.create({
        data: {
          email: u.email,
          name: u.name,
          username: u.username,
          role: u.role,
          bio: u.bio,
          emailVerified: true,
          preference: {
            create: {
              preferredQuality: u.tier === 'FREE' ? 'STANDARD' : 'LOSSLESS',
              crossfadeSeconds: 4,
              gaplessPlayback: true,
              favoriteGenres: ['synthwave', 'ambient', 'indie-electronic'],
              favoriteMoods: ['chill', 'focus', 'energetic'],
            },
          },
          subscriptions: {
            create: {
              tier: u.tier,
              status: 'ACTIVE',
              currentPeriodStart: new Date(),
              currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
          },
        },
      });
      userId = created.id;
      const hashedPassword = await hashBetterAuthPassword(u.password);
      await prisma.account.create({
        data: {
          accountId: created.id,
          providerId: 'credential',
          userId: created.id,
          password: hashedPassword,
        },
      });
    } else {
      userId = existing.id;
    }
    userMap.set(u.email, userId);
  }

  if (existingTracks > 0) {
    console.log('Seed skipped catalog recreation since catalog already exists.');
    return;
  }

  // 2. Seed Genres
  const genresSpec = [
    { name: 'Synthwave', colorHex: '#E13300', description: 'Retro-futuristic analog synthesizers and driving basslines.' },
    { name: 'Ambient', colorHex: '#1E3264', description: 'Spacious atmospheric textures for deep focus and calm.' },
    { name: 'Indie Electronic', colorHex: '#8D67AB', description: 'Warm vocal chops, crisp percussion, and nocturnal grooves.' },
    { name: 'Lo-Fi Beats', colorHex: '#477D95', description: 'Dusty tape loops and relaxed hip-hop rhythms.' },
    { name: 'Deep House', colorHex: '#148A08', description: 'Hypnotic four-on-the-floor pulse and lush chords.' },
    { name: 'Acoustic Folk', colorHex: '#BA5D07', description: 'Organic strings, warm harmonies, and intimate storytelling.' },
    { name: 'Jazz Fusion', colorHex: '#503750', description: 'Improvisational electric piano, groove bass, and brass.' },
    { name: 'Cyberpunk', colorHex: '#AF2896', description: 'High-octane industrial synths and dystopian energy.' },
  ];

  const genreMap = new Map<string, string>();
  for (const g of genresSpec) {
    const slug = slugify(g.name);
    const created = await prisma.genre.upsert({
      where: { slug },
      update: { colorHex: g.colorHex, description: g.description },
      create: { name: g.name, slug, colorHex: g.colorHex, description: g.description },
    });
    genreMap.set(slug, created.id);
  }

  // 3. Seed Artists + Artwork
  const artistsSpec = [
    { name: 'Kaelen Voss', country: 'DE', listeners: 1420000, verified: true, c1: '#1db954', c2: '#0f2027', bio: 'Berlin-based analog synthesizer architect blending melancholic arpeggios with deep sub-bass.' },
    { name: 'Nora Solis', country: 'IS', listeners: 985000, verified: true, c1: '#3b82f6', c2: '#1e1b4b', bio: 'Reykjavik composer known for glacial ambient soundscapes and warm harmonic swells.' },
    { name: 'Velvet Circuit', country: 'US', listeners: 2150000, verified: true, c1: '#f43f5e', c2: '#2e1065', bio: 'Los Angeles duo crafting neon-soaked synthwave and nocturnal dance anthems.' },
    { name: 'Sora Takahashi', country: 'JP', listeners: 1640000, verified: true, c1: '#f59e0b', c2: '#1f2937', bio: 'Tokyo lo-fi beatmaker and Rhodes pianist recording late-night study sessions.' },
    { name: 'The Cedar Collective', country: 'CA', listeners: 540000, verified: true, c1: '#10b981', c2: '#064e3b', bio: 'Indie acoustic ensemble rooted in Pacific Northwest folk harmonies.' },
    { name: 'Aarav Mehta', country: 'IN', listeners: 1290000, verified: true, c1: '#8b5cf6', c2: '#111827', bio: 'Mumbai electronic & jazz fusion producer weaving classical motifs into modern club rhythms.' },
  ];

  const artistIds: string[] = [];
  for (const a of artistsSpec) {
    const slug = slugify(a.name);
    const artFile = `artist-${slug}.svg`;
    await fs.writeFile(path.join(artworkDir, artFile), generateArtworkSvg(a.name, 'Artist • Sonora', a.c1, a.c2), 'utf8');
    const created = await prisma.artist.create({
      data: {
        name: a.name,
        slug,
        bio: a.bio,
        country: a.country,
        verified: a.verified,
        monthlyListeners: a.listeners,
        imageUrl: `/api/v1/streaming/artwork/${artFile}`,
        bannerUrl: `/api/v1/streaming/artwork/${artFile}`,
      },
    });
    artistIds.push(created.id);
  }

  // 4. Seed Albums & Tracks with REAL synthesized WAV audio
  const albumsSpec = [
    {
      title: 'Midnight Telemetry',
      artistIdx: 0,
      type: 'ALBUM' as const,
      releaseDate: '2026-09-18',
      c1: '#059669',
      c2: '#09090b',
      tracks: [
        { title: 'Signal Through Fog', duration: 24, bpm: 118, root: 57, scale: [0, 3, 5, 7, 10], mood: 'focus', genre: 'synthwave', energy: 0.72, valence: 0.45, dance: 0.68, acoustic: 0.12, synthMood: 'energetic' as const },
        { title: 'Substation 09', duration: 22, bpm: 124, root: 60, scale: [0, 2, 3, 7, 10], mood: 'energetic', genre: 'cyberpunk', energy: 0.88, valence: 0.52, dance: 0.79, acoustic: 0.08, synthMood: 'energetic' as const },
        { title: 'Glass Horizon', duration: 26, bpm: 98, root: 55, scale: [0, 2, 4, 7, 9], mood: 'chill', genre: 'indie-electronic', energy: 0.54, valence: 0.64, dance: 0.58, acoustic: 0.25, synthMood: 'chill' as const },
      ],
    },
    {
      title: 'Glacial Echoes',
      artistIdx: 1,
      type: 'ALBUM' as const,
      releaseDate: '2026-10-04',
      c1: '#2563eb',
      c2: '#0f172a',
      tracks: [
        { title: 'Aurora Drift', duration: 28, bpm: 76, root: 53, scale: [0, 2, 4, 7, 11], mood: 'calm', genre: 'ambient', energy: 0.25, valence: 0.48, dance: 0.22, acoustic: 0.62, synthMood: 'ambient' as const },
        { title: 'Fjord Resonance', duration: 25, bpm: 82, root: 58, scale: [0, 3, 7, 10, 12], mood: 'melancholic', genre: 'ambient', energy: 0.31, valence: 0.32, dance: 0.28, acoustic: 0.58, synthMood: 'ambient' as const },
        { title: 'Starlight Over Vik', duration: 24, bpm: 88, root: 62, scale: [0, 2, 5, 7, 9], mood: 'calm', genre: 'ambient', energy: 0.36, valence: 0.55, dance: 0.31, acoustic: 0.54, synthMood: 'ambient' as const },
      ],
    },
    {
      title: 'Neon Boulevard',
      artistIdx: 2,
      type: 'ALBUM' as const,
      releaseDate: '2026-11-12',
      c1: '#e11d48',
      c2: '#1e1b4b',
      tracks: [
        { title: 'Chrome Heartbeat', duration: 22, bpm: 128, root: 61, scale: [0, 3, 5, 7, 10], mood: 'energetic', genre: 'synthwave', energy: 0.91, valence: 0.74, dance: 0.85, acoustic: 0.05, synthMood: 'energetic' as const },
        { title: 'Sunset Drive 1989', duration: 25, bpm: 112, root: 59, scale: [0, 2, 4, 7, 9], mood: 'happy', genre: 'synthwave', energy: 0.78, valence: 0.81, dance: 0.76, acoustic: 0.1, synthMood: 'energetic' as const },
        { title: 'Afterhours Arcade', duration: 23, bpm: 122, root: 64, scale: [0, 3, 5, 6, 7, 10], mood: 'party', genre: 'deep-house', energy: 0.84, valence: 0.69, dance: 0.88, acoustic: 0.09, synthMood: 'energetic' as const },
      ],
    },
    {
      title: 'Rain on Shibuya Glass',
      artistIdx: 3,
      type: 'EP' as const,
      releaseDate: '2026-08-22',
      c1: '#d97706',
      c2: '#18181b',
      tracks: [
        { title: 'Convenience Store 2AM', duration: 24, bpm: 84, root: 56, scale: [0, 2, 4, 7, 9], mood: 'chill', genre: 'lo-fi-beats', energy: 0.42, valence: 0.58, dance: 0.61, acoustic: 0.48, synthMood: 'chill' as const },
        { title: 'Warm Matcha Tape', duration: 22, bpm: 80, root: 60, scale: [0, 3, 5, 7, 10], mood: 'focus', genre: 'lo-fi-beats', energy: 0.39, valence: 0.54, dance: 0.57, acoustic: 0.52, synthMood: 'chill' as const },
        { title: 'Last Train Home', duration: 26, bpm: 78, root: 55, scale: [0, 2, 3, 7, 9], mood: 'melancholic', genre: 'lo-fi-beats', energy: 0.34, valence: 0.41, dance: 0.49, acoustic: 0.56, synthMood: 'melancholic' as const },
      ],
    },
    {
      title: 'Timberline Sessions',
      artistIdx: 4,
      type: 'ALBUM' as const,
      releaseDate: '2026-07-10',
      c1: '#059669',
      c2: '#1c1917',
      tracks: [
        { title: 'Pinecone Waltz', duration: 24, bpm: 94, root: 62, scale: [0, 2, 4, 7, 9], mood: 'calm', genre: 'acoustic-folk', energy: 0.44, valence: 0.72, dance: 0.46, acoustic: 0.89, synthMood: 'chill' as const },
        { title: 'Morning Mist Creek', duration: 22, bpm: 90, root: 57, scale: [0, 2, 4, 5, 7, 9], mood: 'chill', genre: 'acoustic-folk', energy: 0.38, valence: 0.65, dance: 0.41, acoustic: 0.92, synthMood: 'chill' as const },
        { title: 'Campfire Lanterns', duration: 25, bpm: 100, root: 64, scale: [0, 2, 4, 7, 9], mood: 'happy', genre: 'acoustic-folk', energy: 0.52, valence: 0.79, dance: 0.53, acoustic: 0.85, synthMood: 'chill' as const },
      ],
    },
    {
      title: 'Monsoon Circuitry',
      artistIdx: 5,
      type: 'ALBUM' as const,
      releaseDate: '2026-11-28',
      c1: '#7c3aed',
      c2: '#09090b',
      tracks: [
        { title: 'Marine Drive Midnight', duration: 25, bpm: 116, root: 60, scale: [0, 1, 4, 5, 7, 8, 11], mood: 'focus', genre: 'jazz-fusion', energy: 0.69, valence: 0.61, dance: 0.74, acoustic: 0.35, synthMood: 'chill' as const },
        { title: 'Electric Raga', duration: 26, bpm: 124, root: 62, scale: [0, 2, 4, 6, 7, 9, 11], mood: 'energetic', genre: 'deep-house', energy: 0.83, valence: 0.76, dance: 0.86, acoustic: 0.22, synthMood: 'energetic' as const },
        { title: 'Velvet Monsoon', duration: 24, bpm: 108, root: 58, scale: [0, 2, 3, 7, 9], mood: 'chill', genre: 'indie-electronic', energy: 0.61, valence: 0.59, dance: 0.71, acoustic: 0.31, synthMood: 'chill' as const },
      ],
    },
  ];

  const createdTrackIds: string[] = [];
  const createdAlbumIds: string[] = [];

  for (let aIdx = 0; aIdx < albumsSpec.length; aIdx++) {
    const alb = albumsSpec[aIdx]!;
    const artistId = artistIds[alb.artistIdx]!;
    const artistName = artistsSpec[alb.artistIdx]!.name;
    const albumSlug = slugify(alb.title);
    const coverFile = `album-${albumSlug}.svg`;
    await fs.writeFile(path.join(artworkDir, coverFile), generateArtworkSvg(alb.title, artistName, alb.c1, alb.c2), 'utf8');

    const album = await prisma.album.create({
      data: {
        title: alb.title,
        slug: albumSlug,
        artistId,
        albumType: alb.type,
        releaseDate: new Date(alb.releaseDate),
        coverUrl: `/api/v1/streaming/artwork/${coverFile}`,
        label: 'Sonora Originals',
      },
    });
    createdAlbumIds.push(album.id);

    for (let tIdx = 0; tIdx < alb.tracks.length; tIdx++) {
      const tr = alb.tracks[tIdx]!;
      const trackSlug = slugify(`${alb.title}-${tr.title}`);
      const audioFile = `${trackSlug}.wav`;
      const spec: SynthTrackSpec = {
        durationSec: tr.duration,
        bpm: tr.bpm,
        rootMidi: tr.root,
        scaleIntervals: tr.scale,
        mood: tr.synthMood,
      };
      const wavBuffer = synthesizeWavBuffer(spec);
      await fs.writeFile(path.join(tracksDir, audioFile), wavBuffer);

      const genreId = genreMap.get(tr.genre);
      const genreIdx = Array.from(genreMap.keys()).indexOf(tr.genre);

      const track = await prisma.track.create({
        data: {
          title: tr.title,
          slug: trackSlug,
          artistId,
          albumId: album.id,
          durationSec: tr.duration,
          trackNumber: tIdx + 1,
          explicit: false,
          playCount: Math.floor(15000 + Math.random() * 450000),
          sourceKey: `tracks/${audioFile}`,
          audioKey: `tracks/${audioFile}`,
          coverUrl: album.coverUrl,
          mood: tr.mood,
          bpm: tr.bpm,
          energy: tr.energy,
          valence: tr.valence,
          danceability: tr.dance,
          acousticness: tr.acoustic,
          embedding: buildEmbedding(tr.energy, tr.valence, tr.dance, tr.acoustic, tr.bpm, Math.max(0, genreIdx)),
          isLicensed: true,
          isPublished: true,
          genres: genreId ? { create: [{ genreId }] } : undefined,
          renditions: {
            create: [
              { quality: 'STANDARD', format: 'wav', bitrate: 128, storageKey: `tracks/${audioFile}`, sizeBytes: wavBuffer.length },
              { quality: 'HIGH', format: 'wav', bitrate: 256, storageKey: `tracks/${audioFile}`, sizeBytes: wavBuffer.length },
              { quality: 'LOSSLESS', format: 'wav', bitrate: 320, storageKey: `tracks/${audioFile}`, sizeBytes: wavBuffer.length },
            ],
          },
          lyrics: {
            create: {
              isSynced: true,
              language: 'en',
              plainText: `${tr.title}\nCity lights shimmer through the glass\nFrequencies rise in the midnight air\nHold the rhythm as the hours pass\nSoundwaves echo everywhere`,
              lrcText: `[00:01.00] ${tr.title}\n[00:04.50] City lights shimmer through the glass\n[00:09.00] Frequencies rise in the midnight air\n[00:14.00] Hold the rhythm as the hours pass\n[00:19.00] Soundwaves echo everywhere`,
            },
          },
        },
      });
      createdTrackIds.push(track.id);
    }
  }

  // 5. Seed Playlists
  const alexId = userMap.get('alex@sonora.local')!;
  const mayaId = userMap.get('maya@sonora.local')!;
  const adminId = userMap.get('admin@sonora.local')!;

  const playlistsSpec = [
    {
      name: 'Night Drive Synth',
      description: 'Analog horizons, neon pulse, and late-night highway momentum.',
      ownerId: adminId,
      isPublic: true,
      isFeatured: true,
      isCollaborative: false,
      c1: '#db2777',
      c2: '#0f172a',
      trackIndices: [0, 1, 6, 7, 8, 16],
    },
    {
      name: 'Deep Focus Ambient',
      description: 'Zero distractions. Pure harmonic textures for deep engineering work.',
      ownerId: adminId,
      isPublic: true,
      isFeatured: true,
      isCollaborative: false,
      c1: '#0284c7',
      c2: '#09090b',
      trackIndices: [3, 4, 5, 9, 10, 11],
    },
    {
      name: 'Weekend Indie & Acoustic',
      description: 'Warm strings and cozy afternoon electronic grooves.',
      ownerId: alexId,
      isPublic: true,
      isFeatured: true,
      isCollaborative: true,
      c1: '#16a34a',
      c2: '#14532d',
      trackIndices: [2, 12, 13, 14, 15, 17],
    },
    {
      name: 'Alex & Maya Shared Mix',
      description: 'Our collaborative favorites.',
      ownerId: alexId,
      isPublic: true,
      isFeatured: false,
      isCollaborative: true,
      c1: '#9333ea',
      c2: '#1e1b4b',
      trackIndices: [0, 3, 7, 10, 15, 16],
    },
  ];

  for (const pl of playlistsSpec) {
    const coverFile = `playlist-${slugify(pl.name)}.svg`;
    await fs.writeFile(path.join(artworkDir, coverFile), generateArtworkSvg(pl.name, 'Curated Playlist • Sonora', pl.c1, pl.c2), 'utf8');
    const created = await prisma.playlist.create({
      data: {
        name: pl.name,
        description: pl.description,
        ownerId: pl.ownerId,
        isPublic: pl.isPublic,
        isFeatured: pl.isFeatured,
        isCollaborative: pl.isCollaborative,
        coverUrl: `/api/v1/streaming/artwork/${coverFile}`,
        tracks: {
          create: pl.trackIndices
            .map((idx, pos) => ({
              trackId: createdTrackIds[idx]!,
              position: pos,
              addedById: pl.ownerId,
            }))
            .filter((item) => Boolean(item.trackId)),
        },
      },
    });
    if (pl.isCollaborative) {
      await prisma.playlistCollaborator.create({
        data: { playlistId: created.id, userId: mayaId, canEdit: true },
      });
    }
  }

  // 6. Seed Podcasts & Episodes
  const podcastsSpec = [
    {
      title: 'Behind the Synth',
      host: 'Kaelen Voss',
      category: 'Music Production',
      description: 'Conversations with sound designers and composers on building sonic worlds.',
      c1: '#ea580c',
      c2: '#18181b',
      episodes: [
        { title: 'Ep 1: Designing Warm Analog Pads', duration: 20 },
        { title: 'Ep 2: Spatial Mixing for Headphones', duration: 22 },
      ],
    },
    {
      title: 'The Listener Lab',
      host: 'Elena Vance',
      category: 'Music & Tech',
      description: 'How music streaming architectures, psychoacoustics, and AI shape discovery.',
      c1: '#0d9488',
      c2: '#09090b',
      episodes: [
        { title: 'Ep 1: Vector Embeddings in Music Discovery', duration: 20 },
        { title: 'Ep 2: Adaptive Bitrate & Gapless Playback', duration: 22 },
      ],
    },
  ];

  for (const pod of podcastsSpec) {
    const podSlug = slugify(pod.title);
    const coverFile = `podcast-${podSlug}.svg`;
    await fs.writeFile(path.join(artworkDir, coverFile), generateArtworkSvg(pod.title, pod.host, pod.c1, pod.c2), 'utf8');
    const podcast = await prisma.podcast.create({
      data: {
        title: pod.title,
        slug: podSlug,
        host: pod.host,
        category: pod.category,
        description: pod.description,
        coverUrl: `/api/v1/streaming/artwork/${coverFile}`,
      },
    });
    for (let i = 0; i < pod.episodes.length; i++) {
      const ep = pod.episodes[i]!;
      const epFile = `${podSlug}-ep${i + 1}.wav`;
      const wav = synthesizeWavBuffer({
        durationSec: ep.duration,
        bpm: 90,
        rootMidi: 55,
        scaleIntervals: [0, 4, 7],
        mood: 'podcast',
      });
      await fs.writeFile(path.join(podcastsDir, epFile), wav);
      await prisma.episode.create({
        data: {
          podcastId: podcast.id,
          title: ep.title,
          description: `${ep.title} — ${pod.description}`,
          audioKey: `podcasts/${epFile}`,
          durationSec: ep.duration,
          episodeNum: i + 1,
        },
      });
    }
  }

  // 7. Seed User Activity (Liked tracks, Saved albums, Follows, Listening History, Payments, Notifications)
  for (const tid of createdTrackIds.slice(0, 6)) {
    await prisma.likedTrack.create({ data: { userId: alexId, trackId: tid } });
    await prisma.listeningHistory.create({
      data: { userId: alexId, trackId: tid, durationSec: 22, completed: true },
    });
    await prisma.playbackEvent.create({
      data: { userId: alexId, trackId: tid, eventType: 'COMPLETE', positionSec: 22, durationListenedSec: 22, quality: 'LOSSLESS' },
    });
  }
  for (const tid of createdTrackIds.slice(3, 8)) {
    await prisma.likedTrack.create({ data: { userId: mayaId, trackId: tid } });
    await prisma.listeningHistory.create({
      data: { userId: mayaId, trackId: tid, durationSec: 20, completed: true },
    });
  }

  for (const aid of createdAlbumIds.slice(0, 3)) {
    await prisma.savedAlbum.create({ data: { userId: alexId, albumId: aid } });
  }
  for (const artistId of artistIds.slice(0, 3)) {
    await prisma.follow.create({
      data: { followerId: alexId, targetType: 'ARTIST', targetArtistId: artistId },
    });
  }
  await prisma.follow.create({
    data: { followerId: alexId, targetType: 'USER', targetUserId: mayaId },
  });
  await prisma.follow.create({
    data: { followerId: mayaId, targetType: 'USER', targetUserId: alexId },
  });

  await prisma.payment.create({
    data: {
      userId: alexId,
      provider: 'STRIPE',
      providerPaymentId: 'pi_seed_alex_001',
      amount: 999,
      currency: 'USD',
      status: 'SUCCEEDED',
      planId: 'PREMIUM_MONTHLY',
    },
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: alexId,
        type: 'NEW_RELEASE',
        title: 'New Album from Aarav Mehta',
        message: 'Monsoon Circuitry is now streaming in Lossless audio.',
        linkUrl: `/album/${createdAlbumIds[5]}`,
      },
      {
        userId: mayaId,
        type: 'PLAYLIST_INVITE',
        title: 'Collaborative Playlist Access',
        message: 'Alex invited you to collaborate on Alex & Maya Shared Mix.',
        linkUrl: '/library',
      },
    ],
  });

  await prisma.adminAuditLog.create({
    data: {
      actorId: adminId,
      action: 'SEED_CATALOG',
      entityType: 'SYSTEM',
      details: { tracks: createdTrackIds.length, albums: createdAlbumIds.length },
    },
  });

  console.log(`Seed complete: ${createdTrackIds.length} tracks, ${createdAlbumIds.length} albums, ${artistIds.length} artists.`);
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
