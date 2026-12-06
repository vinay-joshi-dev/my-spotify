import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { cosineSimilarity } from '@sonora/shared';

@Injectable()
export class RecommendationsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getHomeFeed(userId: string | null) {
    const [trendingTracks, newReleases, popularAlbums, featuredPlaylists, genres, artists, podcasts] =
      await Promise.all([
        this.prisma.client.track.findMany({
          where: { isPublished: true, isLicensed: true },
          orderBy: { playCount: 'desc' },
          take: 10,
          include: {
            artist: true,
            album: { select: { id: true, title: true, coverUrl: true } },
            genres: { include: { genre: true } },
            lyrics: { select: { id: true } },
          },
        }),
        this.prisma.client.album.findMany({
          where: { isPublished: true },
          orderBy: { releaseDate: 'desc' },
          take: 8,
          include: { artist: true },
        }),
        this.prisma.client.album.findMany({
          where: { isPublished: true },
          orderBy: { savedBy: { _count: 'desc' } },
          take: 8,
          include: { artist: true },
        }),
        this.prisma.client.playlist.findMany({
          where: { isPublic: true, isFeatured: true },
          include: {
            owner: { select: { id: true, name: true, username: true, image: true } },
            _count: { select: { tracks: true, followers: true } },
          },
          take: 8,
        }),
        this.prisma.client.genre.findMany({ orderBy: { name: 'asc' } }),
        this.prisma.client.artist.findMany({
          orderBy: { monthlyListeners: 'desc' },
          take: 8,
        }),
        this.prisma.client.podcast.findMany({
          where: { isPublished: true },
          include: { episodes: { orderBy: { episodeNum: 'asc' } } },
          take: 6,
        }),
      ]);

    const discoverWeekly = await this.getDiscoverWeekly(userId);
    const dailyMixes = await this.getDailyMixes(userId);

    const recentlyPlayed = userId
      ? await this.prisma.client.listeningHistory.findMany({
          where: { userId },
          orderBy: { playedAt: 'desc' },
          take: 12,
          include: {
            track: {
              include: {
                artist: true,
                album: { select: { id: true, title: true, coverUrl: true } },
              },
            },
          },
        })
      : [];

    const likedSet = userId
      ? new Set(
          (
            await this.prisma.client.likedTrack.findMany({
              where: { userId },
              select: { trackId: true },
            })
          ).map((l) => l.trackId)
        )
      : new Set<string>();

    const formatTrack = (t: (typeof trendingTracks)[number]) => ({
      ...t,
      coverUrl: t.coverUrl ?? t.album?.coverUrl ?? null,
      genres: t.genres.map((g) => g.genre),
      isLiked: likedSet.has(t.id),
      hasLyrics: Boolean(t.lyrics),
    });

    const recentUnique: typeof trendingTracks = [];
    const seenRecent = new Set<string>();
    for (const h of recentlyPlayed) {
      if (!seenRecent.has(h.trackId)) {
        seenRecent.add(h.trackId);
        recentUnique.push({
          ...h.track,
          genres: [],
          lyrics: null,
        } as unknown as (typeof trendingTracks)[number]);
      }
    }

    return {
      recentlyPlayed: recentUnique.slice(0, 6).map(formatTrack),
      discoverWeekly,
      dailyMixes,
      trendingTracks: trendingTracks.map(formatTrack),
      newReleases,
      popularAlbums,
      featuredPlaylists: featuredPlaylists.map((p) => ({
        ...p,
        trackCount: p._count.tracks,
        followerCount: p._count.followers,
      })),
      recommendedArtists: artists,
      genres,
      podcasts,
      moods: ['chill', 'focus', 'energetic', 'happy', 'calm', 'melancholic', 'party'],
    };
  }

  /**
   * Hybrid recommendation engine combining:
   * 1. User taste vector from ListeningHistory & LikedTracks (content-based + pgvector/cosine similarity)
   * 2. Co-listening collaborative filtering (users who liked/played similar tracks)
   * 3. Track popularity & recency smoothing
   */
  async getDiscoverWeekly(userId: string | null) {
    const allTracks = await this.prisma.client.track.findMany({
      where: { isPublished: true, isLicensed: true },
      include: {
        artist: true,
        album: { select: { id: true, title: true, coverUrl: true } },
        genres: { include: { genre: true } },
        lyrics: { select: { id: true } },
      },
    });

    if (!userId) {
      return allTracks
        .sort((a, b) => b.playCount - a.playCount)
        .slice(0, 10)
        .map((t) => ({
          ...t,
          coverUrl: t.coverUrl ?? t.album?.coverUrl ?? null,
          genres: t.genres.map((g) => g.genre),
          hasLyrics: Boolean(t.lyrics),
          reason: 'Popular on Sonora',
        }));
    }

    const [history, liked, preference] = await Promise.all([
      this.prisma.client.listeningHistory.findMany({
        where: { userId },
        orderBy: { playedAt: 'desc' },
        take: 40,
        include: { track: true },
      }),
      this.prisma.client.likedTrack.findMany({
        where: { userId },
        include: { track: true },
      }),
      this.prisma.client.userPreference.findUnique({ where: { userId } }),
    ]);

    const interactedTrackIds = new Set<string>([
      ...history.map((h) => h.trackId),
      ...liked.map((l) => l.trackId),
    ]);

    // Build user taste vector (average of liked * 1.5 + played embeddings)
    const dim = 16;
    const tasteVector = new Array<number>(dim).fill(0);
    let totalWeight = 0;

    for (const l of liked) {
      if (l.track.embedding.length === dim) {
        for (let i = 0; i < dim; i++) {
          tasteVector[i] = (tasteVector[i] ?? 0) + (l.track.embedding[i] ?? 0) * 1.5;
        }
        totalWeight += 1.5;
      }
    }
    for (const h of history) {
      if (h.track.embedding.length === dim) {
        const w = h.completed ? 1.0 : 0.5;
        for (let i = 0; i < dim; i++) {
          tasteVector[i] = (tasteVector[i] ?? 0) + (h.track.embedding[i] ?? 0) * w;
        }
        totalWeight += w;
      }
    }

    if (totalWeight > 0) {
      for (let i = 0; i < dim; i++) {
        tasteVector[i] = (tasteVector[i] ?? 0) / totalWeight;
      }
    }

    // Collaborative filtering: find peer users who liked overlapping tracks
    const peerLikes = interactedTrackIds.size
      ? await this.prisma.client.likedTrack.findMany({
          where: {
            trackId: { in: Array.from(interactedTrackIds) },
            userId: { not: userId },
          },
          select: { userId: true },
          take: 50,
        })
      : [];
    const peerIds = Array.from(new Set(peerLikes.map((p) => p.userId)));

    const collabTrackCounts = new Map<string, number>();
    if (peerIds.length > 0) {
      const peerTracks = await this.prisma.client.likedTrack.findMany({
        where: { userId: { in: peerIds } },
        select: { trackId: true },
      });
      for (const pt of peerTracks) {
        collabTrackCounts.set(pt.trackId, (collabTrackCounts.get(pt.trackId) ?? 0) + 1);
      }
    }

    const favGenres = new Set(preference?.favoriteGenres ?? []);
    const favMoods = new Set(preference?.favoriteMoods ?? []);

    const scored = allTracks.map((t) => {
      const contentScore = totalWeight > 0 ? cosineSimilarity(tasteVector, t.embedding) : 0.4;
      const collabScore = Math.min(1, (collabTrackCounts.get(t.id) ?? 0) / 5);
      const genreBonus = t.genres.some((g) => favGenres.has(g.genre.slug)) ? 0.15 : 0;
      const moodBonus = t.mood && favMoods.has(t.mood) ? 0.1 : 0;
      const noveltyBonus = interactedTrackIds.has(t.id) ? 0 : 0.15;
      const popScore = Math.min(0.2, Math.log10(Math.max(10, t.playCount)) / 30);

      const finalScore =
        contentScore * 0.45 + collabScore * 0.25 + popScore + genreBonus + moodBonus + noveltyBonus;

      const reason =
        collabScore > 0
          ? 'Listeners with similar taste also enjoy this'
          : totalWeight > 0 && contentScore > 0.75
            ? 'Matches your recent listening profile'
            : genreBonus > 0
              ? 'Based on your favorite genres'
              : 'Recommended for your Discover Weekly';

      return { track: t, score: finalScore, reason };
    });

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 12);

    // Persist latest recommendations asynchronously
    await Promise.all(
      top.slice(0, 6).map((item) =>
        this.prisma.client.recommendation.upsert({
          where: {
            userId_trackId_bucket: {
              userId,
              trackId: item.track.id,
              bucket: 'discover_weekly',
            },
          },
          create: {
            userId,
            trackId: item.track.id,
            score: item.score,
            reason: item.reason,
            bucket: 'discover_weekly',
          },
          update: { score: item.score, reason: item.reason },
        })
      )
    );

    return top.map(({ track, score, reason }) => ({
      ...track,
      coverUrl: track.coverUrl ?? track.album?.coverUrl ?? null,
      genres: track.genres.map((g) => g.genre),
      isLiked: liked.some((l) => l.trackId === track.id),
      hasLyrics: Boolean(track.lyrics),
      recommendationScore: Number(score.toFixed(3)),
      reason,
    }));
  }

  async getDailyMixes(userId: string | null) {
    const genres = await this.prisma.client.genre.findMany({
      include: {
        tracks: {
          include: {
            track: {
              include: {
                artist: true,
                album: { select: { id: true, title: true, coverUrl: true } },
              },
            },
          },
        },
      },
      take: 6,
    });

    return genres
      .filter((g) => g.tracks.length > 0)
      .slice(0, 4)
      .map((g, idx) => ({
        id: `daily-mix-${idx + 1}`,
        title: `Daily Mix ${idx + 1}`,
        subtitle: `${g.name} • Personalized blend`,
        colorHex: g.colorHex,
        genreSlug: g.slug,
        coverUrl: g.tracks[0]?.track.coverUrl ?? g.tracks[0]?.track.album?.coverUrl ?? null,
        tracks: g.tracks.slice(0, 8).map((tg) => ({
          ...tg.track,
          coverUrl: tg.track.coverUrl ?? tg.track.album?.coverUrl ?? null,
        })),
        personalizedFor: userId ? 'you' : 'guests',
      }));
  }

  async getRadioQueue(seedType: string, seedId: string) {
    if (seedType === 'track') {
      const seed = await this.prisma.client.track.findUnique({ where: { id: seedId } });
      const candidates = await this.prisma.client.track.findMany({
        where: { isPublished: true, isLicensed: true },
        include: {
          artist: true,
          album: { select: { id: true, title: true, coverUrl: true } },
        },
      });
      if (!seed) return candidates.slice(0, 12);
      return candidates
        .map((c) => ({
          track: c,
          score: c.id === seed.id ? 2 : cosineSimilarity(seed.embedding, c.embedding),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 15)
        .map((x) => ({
          ...x.track,
          coverUrl: x.track.coverUrl ?? x.track.album?.coverUrl ?? null,
        }));
    }

    if (seedType === 'artist') {
      return this.prisma.client.track.findMany({
        where: { isPublished: true, OR: [{ artistId: seedId }, { artist: { slug: seedId } }] },
        include: { artist: true, album: { select: { id: true, title: true, coverUrl: true } } },
        orderBy: { playCount: 'desc' },
        take: 15,
      });
    }

    return this.prisma.client.track.findMany({
      where: {
        isPublished: true,
        ...(seedId ? { genres: { some: { genre: { slug: seedId } } } } : {}),
      },
      include: { artist: true, album: { select: { id: true, title: true, coverUrl: true } } },
      orderBy: { playCount: 'desc' },
      take: 15,
    });
  }
}
