import { Controller, Delete, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthGuard, CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { searchQuerySchema } from '@sonora/validation';

@Controller('api/v1/search')
export class SearchController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  @UseGuards(OptionalAuthGuard)
  async search(
    @CurrentUser() user: AuthenticatedUser | null,
    @Query() rawQuery: Record<string, string | undefined>
  ) {
    const parsed = searchQuerySchema.parse(rawQuery);
    const q = parsed.q.trim();
    const skip = (parsed.page - 1) * parsed.limit;

    if (user && q.length >= 2) {
      await this.prisma.client.searchHistory.create({
        data: { userId: user.id, query: q },
      });
    }

    const wantAll = parsed.type === 'all';
    const takeEach = wantAll ? Math.min(8, parsed.limit) : parsed.limit;

    const [tracks, albums, artists, playlists, podcasts] = await Promise.all([
      wantAll || parsed.type === 'tracks'
        ? this.searchTracks(q, parsed.genre, parsed.mood, parsed.explicit, wantAll ? 0 : skip, takeEach)
        : Promise.resolve([]),
      wantAll || parsed.type === 'albums'
        ? this.prisma.client.album.findMany({
            where: {
              isPublished: true,
              ...(q
                ? {
                    OR: [
                      { title: { contains: q, mode: 'insensitive' } },
                      { artist: { name: { contains: q, mode: 'insensitive' } } },
                    ],
                  }
                : {}),
            },
            include: { artist: true },
            orderBy: { releaseDate: 'desc' },
            skip: wantAll ? 0 : skip,
            take: takeEach,
          })
        : Promise.resolve([]),
      wantAll || parsed.type === 'artists'
        ? this.prisma.client.artist.findMany({
            where: q ? { name: { contains: q, mode: 'insensitive' } } : undefined,
            orderBy: { monthlyListeners: 'desc' },
            skip: wantAll ? 0 : skip,
            take: takeEach,
          })
        : Promise.resolve([]),
      wantAll || parsed.type === 'playlists'
        ? this.prisma.client.playlist.findMany({
            where: {
              isPublic: true,
              ...(q
                ? {
                    OR: [
                      { name: { contains: q, mode: 'insensitive' } },
                      { description: { contains: q, mode: 'insensitive' } },
                    ],
                  }
                : {}),
            },
            include: {
              owner: { select: { id: true, name: true, username: true, image: true } },
              _count: { select: { tracks: true, followers: true } },
            },
            orderBy: { isFeatured: 'desc' },
            skip: wantAll ? 0 : skip,
            take: takeEach,
          })
        : Promise.resolve([]),
      wantAll || parsed.type === 'podcasts'
        ? this.prisma.client.podcast.findMany({
            where: {
              isPublished: true,
              ...(q
                ? {
                    OR: [
                      { title: { contains: q, mode: 'insensitive' } },
                      { host: { contains: q, mode: 'insensitive' } },
                    ],
                  }
                : {}),
            },
            include: { _count: { select: { episodes: true } } },
            skip: wantAll ? 0 : skip,
            take: takeEach,
          })
        : Promise.resolve([]),
    ]);

    return {
      query: q,
      tracks,
      albums,
      artists,
      playlists: playlists.map((p) => ({
        ...p,
        trackCount: p._count.tracks,
        followerCount: p._count.followers,
      })),
      podcasts,
    };
  }

  private async searchTracks(
    q: string,
    genre: string | undefined,
    mood: string | undefined,
    explicit: boolean | undefined,
    skip: number,
    take: number
  ) {
    // Use PostgreSQL trigram fuzzy matching when query is provided and pg_trgm is available
    let fuzzyIds: string[] | null = null;
    if (q.length >= 2) {
      try {
        const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
          SELECT t.id
          FROM "Track" t
          LEFT JOIN "Artist" a ON a.id = t."artistId"
          WHERE t."isPublished" = true AND t."isLicensed" = true
            AND (
              t.title ILIKE ${'%' + q + '%'}
              OR a.name ILIKE ${'%' + q + '%'}
              OR similarity(t.title, ${q}) > 0.18
              OR similarity(a.name, ${q}) > 0.18
            )
          ORDER BY GREATEST(similarity(t.title, ${q}), similarity(a.name, ${q})) DESC, t."playCount" DESC
          OFFSET ${skip}
          LIMIT ${take};
        `;
        fuzzyIds = rows.map((r) => r.id);
      } catch {
        fuzzyIds = null;
      }
    }

    const items = await this.prisma.client.track.findMany({
      where: {
        isPublished: true,
        isLicensed: true,
        ...(mood ? { mood } : {}),
        ...(explicit !== undefined ? { explicit } : {}),
        ...(genre ? { genres: { some: { genre: { slug: genre } } } } : {}),
        ...(fuzzyIds !== null
          ? { id: { in: fuzzyIds } }
          : q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { artist: { name: { contains: q, mode: 'insensitive' } } },
                ],
              }
            : {}),
      },
      include: {
        artist: true,
        album: { select: { id: true, title: true, coverUrl: true } },
        genres: { include: { genre: true } },
        lyrics: { select: { id: true } },
      },
      orderBy: { playCount: 'desc' },
      ...(fuzzyIds === null ? { skip, take } : {}),
    });

    if (fuzzyIds !== null) {
      const order = new Map(fuzzyIds.map((id, idx) => [id, idx]));
      items.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
    }

    return items.map((t) => ({
      ...t,
      coverUrl: t.coverUrl ?? t.album?.coverUrl ?? null,
      genres: t.genres.map((g) => g.genre),
      hasLyrics: Boolean(t.lyrics),
    }));
  }

  @Get('suggestions')
  async suggestions(@Query('q') q = '') {
    const query = q.trim();
    if (!query) return [];

    const [tracks, artists] = await Promise.all([
      this.prisma.client.track.findMany({
        where: { isPublished: true, title: { contains: query, mode: 'insensitive' } },
        select: { id: true, title: true },
        take: 5,
      }),
      this.prisma.client.artist.findMany({
        where: { name: { contains: query, mode: 'insensitive' } },
        select: { id: true, name: true },
        take: 4,
      }),
    ]);

    return [
      ...artists.map((a) => ({ type: 'artist', id: a.id, label: a.name })),
      ...tracks.map((t) => ({ type: 'track', id: t.id, label: t.title })),
    ];
  }

  @Get('trending')
  async trending() {
    const [topTracks, genres] = await Promise.all([
      this.prisma.client.track.findMany({
        where: { isPublished: true },
        orderBy: { playCount: 'desc' },
        take: 6,
        select: { id: true, title: true, mood: true },
      }),
      this.prisma.client.genre.findMany({ take: 8, orderBy: { name: 'asc' } }),
    ]);
    return {
      terms: topTracks.map((t) => t.title),
      genres,
    };
  }

  @Get('history')
  @UseGuards(AuthGuard)
  async getHistory(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.prisma.client.searchHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    const seen = new Set<string>();
    const unique: { id: string; query: string; createdAt: Date }[] = [];
    for (const r of rows) {
      const k = r.query.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      unique.push(r);
    }
    return unique;
  }

  @Delete('history')
  @UseGuards(AuthGuard)
  async clearHistory(@CurrentUser() user: AuthenticatedUser) {
    await this.prisma.client.searchHistory.deleteMany({ where: { userId: user.id } });
    return { cleared: true };
  }
}
