import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';

@Controller('api/v1/analytics')
export class AnalyticsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('me')
  @UseGuards(AuthGuard)
  async getMyListeningStats(@CurrentUser() user: AuthenticatedUser) {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [totalStreams, totalDurationAgg, topTracksRaw] = await Promise.all([
      this.prisma.client.listeningHistory.count({
        where: { userId: user.id, playedAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.client.listeningHistory.aggregate({
        where: { userId: user.id, playedAt: { gte: thirtyDaysAgo } },
        _sum: { durationSec: true },
      }),
      this.prisma.client.listeningHistory.groupBy({
        by: ['trackId'],
        where: { userId: user.id },
        _count: { trackId: true },
        orderBy: { _count: { trackId: 'desc' } },
        take: 5,
      }),
    ]);

    const tracks = await this.prisma.client.track.findMany({
      where: { id: { in: topTracksRaw.map((t) => t.trackId) } },
      include: { artist: true, album: { select: { id: true, title: true, coverUrl: true } } },
    });
    const trackMap = new Map(tracks.map((t) => [t.id, t]));

    return {
      last30DaysStreams: totalStreams,
      last30DaysMinutes: Math.round((totalDurationAgg._sum.durationSec ?? 0) / 60),
      topTracks: topTracksRaw
        .map((r) => ({
          track: trackMap.get(r.trackId),
          plays: r._count.trackId,
        }))
        .filter((x) => Boolean(x.track)),
    };
  }
}
