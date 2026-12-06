import { Controller, Get, Inject, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { paginationSchema } from '@sonora/validation';

@Controller('api/v1/artists')
export class ArtistsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query('page') pageRaw?: string, @Query('limit') limitRaw?: string) {
    const { page, limit } = paginationSchema.parse({ page: pageRaw, limit: limitRaw });
    const [items, total] = await Promise.all([
      this.prisma.client.artist.findMany({
        orderBy: { monthlyListeners: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.client.artist.count(),
    ]);
    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  async getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser | null) {
    const artist = await this.prisma.client.artist.findFirst({
      where: { OR: [{ id }, { slug: id }] },
      include: {
        albums: {
          where: { isPublished: true },
          orderBy: { releaseDate: 'desc' },
          include: { artist: true },
        },
        tracks: {
          where: { isPublished: true, isLicensed: true },
          orderBy: { playCount: 'desc' },
          take: 10,
          include: {
            artist: true,
            album: { select: { id: true, title: true, coverUrl: true } },
            genres: { include: { genre: true } },
            lyrics: { select: { id: true } },
          },
        },
        _count: { select: { followers: true } },
      },
    });
    if (!artist) throw new NotFoundException('Artist not found');

    const isFollowing = user
      ? Boolean(
          await this.prisma.client.follow.findFirst({
            where: {
              followerId: user.id,
              targetType: 'ARTIST',
              targetArtistId: artist.id,
            },
          })
        )
      : false;

    const similarArtists = await this.prisma.client.artist.findMany({
      where: { id: { not: artist.id } },
      orderBy: { monthlyListeners: 'desc' },
      take: 6,
    });

    return {
      ...artist,
      followerCount: artist._count.followers,
      isFollowing,
      similarArtists,
      tracks: artist.tracks.map((t) => ({
        ...t,
        coverUrl: t.coverUrl ?? t.album?.coverUrl ?? null,
        genres: t.genres.map((g) => g.genre),
        hasLyrics: Boolean(t.lyrics),
      })),
    };
  }
}
