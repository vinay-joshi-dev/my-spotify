import { Controller, Get, Inject, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { paginationSchema } from '@sonora/validation';

@Controller('api/v1/albums')
export class AlbumsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('sort') sort?: string
  ) {
    const { page, limit } = paginationSchema.parse({ page: pageRaw, limit: limitRaw });
    const [items, total] = await Promise.all([
      this.prisma.client.album.findMany({
        where: { isPublished: true },
        orderBy: sort === 'newest' ? { releaseDate: 'desc' } : { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          artist: true,
          _count: { select: { tracks: true, savedBy: true } },
        },
      }),
      this.prisma.client.album.count({ where: { isPublished: true } }),
    ]);

    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  async getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser | null) {
    const album = await this.prisma.client.album.findFirst({
      where: { OR: [{ id }, { slug: id }] },
      include: {
        artist: true,
        tracks: {
          where: { isPublished: true },
          orderBy: [{ discNumber: 'asc' }, { trackNumber: 'asc' }],
          include: {
            artist: true,
            album: { select: { id: true, title: true, coverUrl: true } },
            genres: { include: { genre: true } },
            lyrics: { select: { id: true } },
          },
        },
      },
    });
    if (!album) throw new NotFoundException('Album not found');

    const isSaved = user
      ? Boolean(
          await this.prisma.client.savedAlbum.findUnique({
            where: { userId_albumId: { userId: user.id, albumId: album.id } },
          })
        )
      : false;

    const likedSet = user
      ? new Set(
          (
            await this.prisma.client.likedTrack.findMany({
              where: { userId: user.id, trackId: { in: album.tracks.map((t) => t.id) } },
              select: { trackId: true },
            })
          ).map((l) => l.trackId)
        )
      : new Set<string>();

    return {
      ...album,
      isSaved,
      tracks: album.tracks.map((t) => ({
        ...t,
        coverUrl: t.coverUrl ?? album.coverUrl ?? null,
        genres: t.genres.map((g) => g.genre),
        isLiked: likedSet.has(t.id),
        hasLyrics: Boolean(t.lyrics),
      })),
    };
  }
}
