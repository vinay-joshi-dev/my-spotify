import { Controller, Get, Inject, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { ExternalCatalogService } from './external-catalog.service.js';
import { CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { paginationSchema } from '@sonora/validation';
import { cosineSimilarity } from '@sonora/shared';

@Controller('api/v1/tracks')
export class TracksController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ExternalCatalogService) private readonly externalCatalog: ExternalCatalogService
  ) {}

  @Get('online/trending')
  async getOnlineTrending(@Query('genre') genre?: string) {
    return this.externalCatalog.getTrendingOnline(genre);
  }

  @Get('online/search')
  async searchOnline(@Query('q') q = '') {
    return this.externalCatalog.searchOnline(q);
  }

  @Get()
  @UseGuards(OptionalAuthGuard)
  async list(
    @CurrentUser() user: AuthenticatedUser | null,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('genre') genre?: string,
    @Query('mood') mood?: string,
    @Query('sort') sort?: string
  ) {
    const { page, limit } = paginationSchema.parse({ page: pageRaw, limit: limitRaw });
    const where = {
      isPublished: true,
      isLicensed: true,
      ...(mood ? { mood } : {}),
      ...(genre ? { genres: { some: { genre: { slug: genre } } } } : {}),
    };

    const orderBy =
      sort === 'newest'
        ? { createdAt: 'desc' as const }
        : { playCount: 'desc' as const };

    const [items, total] = await Promise.all([
      this.prisma.client.track.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          artist: { select: { id: true, name: true, slug: true, imageUrl: true, verified: true, monthlyListeners: true } },
          album: { select: { id: true, title: true, coverUrl: true } },
          genres: { include: { genre: { select: { id: true, name: true, slug: true } } } },
          lyrics: { select: { id: true } },
        },
      }),
      this.prisma.client.track.count({ where }),
    ]);

    const likedSet = user
      ? new Set(
          (
            await this.prisma.client.likedTrack.findMany({
              where: { userId: user.id, trackId: { in: items.map((t) => t.id) } },
              select: { trackId: true },
            })
          ).map((l) => l.trackId)
        )
      : new Set<string>();

    return {
      data: items.map((t) => ({
        id: t.id,
        title: t.title,
        slug: t.slug,
        durationSec: t.durationSec,
        trackNumber: t.trackNumber,
        explicit: t.explicit,
        playCount: t.playCount,
        audioUrl: null,
        hlsManifestUrl: null,
        coverUrl: t.coverUrl ?? t.album?.coverUrl ?? null,
        mood: t.mood,
        bpm: t.bpm,
        artist: t.artist,
        album: t.album,
        genres: t.genres.map((g) => g.genre),
        isLiked: likedSet.has(t.id),
        hasLyrics: Boolean(t.lyrics),
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  async getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser | null) {
    const track = await this.prisma.client.track.findUnique({
      where: { id },
      include: {
        artist: true,
        album: true,
        genres: { include: { genre: true } },
        renditions: { select: { quality: true, format: true, bitrate: true } },
        lyrics: { select: { id: true, isSynced: true } },
      },
    });
    if (!track || !track.isPublished) {
      throw new NotFoundException('Track not found');
    }

    const isLiked = user
      ? Boolean(
          await this.prisma.client.likedTrack.findUnique({
            where: { userId_trackId: { userId: user.id, trackId: track.id } },
          })
        )
      : false;

    return {
      ...track,
      genres: track.genres.map((g) => g.genre),
      isLiked,
      hasLyrics: Boolean(track.lyrics),
    };
  }

  @Get(':id/similar')
  async getSimilar(@Param('id') id: string) {
    const seed = await this.prisma.client.track.findUnique({
      where: { id },
      include: { genres: true },
    });
    if (!seed) throw new NotFoundException('Track not found');

    const candidates = await this.prisma.client.track.findMany({
      where: { id: { not: seed.id }, isPublished: true, isLicensed: true },
      include: {
        artist: { select: { id: true, name: true, slug: true, imageUrl: true, verified: true, monthlyListeners: true } },
        album: { select: { id: true, title: true, coverUrl: true } },
        genres: { include: { genre: { select: { id: true, name: true, slug: true } } } },
      },
      take: 60,
    });

    const seedGenres = new Set(seed.genres.map((g) => g.genreId));

    return candidates
      .map((cand) => {
        const vectorScore = cosineSimilarity(seed.embedding, cand.embedding);
        const sharedGenres = cand.genres.filter((g) => seedGenres.has(g.genreId)).length;
        const moodBonus = seed.mood && cand.mood === seed.mood ? 0.15 : 0;
        const score = vectorScore * 0.7 + sharedGenres * 0.15 + moodBonus;
        return { cand, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map(({ cand }) => ({
        id: cand.id,
        title: cand.title,
        slug: cand.slug,
        durationSec: cand.durationSec,
        trackNumber: cand.trackNumber,
        explicit: cand.explicit,
        playCount: cand.playCount,
        audioUrl: null,
        hlsManifestUrl: null,
        coverUrl: cand.coverUrl ?? cand.album?.coverUrl ?? null,
        mood: cand.mood,
        bpm: cand.bpm,
        artist: cand.artist,
        album: cand.album,
        genres: cand.genres.map((g) => g.genre),
      }));
  }
}
