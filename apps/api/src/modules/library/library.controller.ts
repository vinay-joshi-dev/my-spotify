import { Controller, Delete, ForbiddenException, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { SubscriptionService } from '../subscription/subscription.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';

@Controller('api/v1/library')
@UseGuards(AuthGuard)
export class LibraryController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SubscriptionService) private readonly subscriptions: SubscriptionService
  ) {}

  @Get('overview')
  async getOverview(@CurrentUser() user: AuthenticatedUser) {
    const [likedCount, playlists, savedAlbums, followedArtists, downloads] = await Promise.all([
      this.prisma.client.likedTrack.count({ where: { userId: user.id } }),
      this.prisma.client.playlist.findMany({
        where: {
          OR: [
            { ownerId: user.id },
            { collaborators: { some: { userId: user.id } } },
            { followers: { some: { followerId: user.id } } },
          ],
        },
        include: {
          owner: { select: { id: true, name: true, username: true, image: true } },
          _count: { select: { tracks: true, followers: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.client.savedAlbum.findMany({
        where: { userId: user.id },
        include: { album: { include: { artist: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.client.follow.findMany({
        where: { followerId: user.id, targetType: 'ARTIST' },
        include: { targetArtist: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.client.download.count({ where: { userId: user.id } }),
    ]);

    return {
      likedCount,
      downloadCount: downloads,
      playlists: playlists.map((p) => ({
        ...p,
        trackCount: p._count.tracks,
        followerCount: p._count.followers,
      })),
      savedAlbums: savedAlbums.map((s) => s.album),
      followedArtists: followedArtists.map((f) => f.targetArtist).filter(Boolean),
    };
  }

  @Get('liked-tracks')
  async getLikedTracks(@CurrentUser() user: AuthenticatedUser) {
    const liked = await this.prisma.client.likedTrack.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        track: {
          include: {
            artist: true,
            album: { select: { id: true, title: true, coverUrl: true } },
            genres: { include: { genre: true } },
            lyrics: { select: { id: true } },
          },
        },
      },
    });
    return liked.map((l) => ({
      ...l.track,
      coverUrl: l.track.coverUrl ?? l.track.album?.coverUrl ?? null,
      genres: l.track.genres.map((g) => g.genre),
      isLiked: true,
      hasLyrics: Boolean(l.track.lyrics),
      likedAt: l.createdAt,
    }));
  }

  @Post('liked-tracks/:trackId')
  async likeTrack(@CurrentUser() user: AuthenticatedUser, @Param('trackId') trackId: string) {
    await this.prisma.client.likedTrack.upsert({
      where: { userId_trackId: { userId: user.id, trackId } },
      create: { userId: user.id, trackId },
      update: {},
    });
    return { liked: true };
  }

  @Delete('liked-tracks/:trackId')
  async unlikeTrack(@CurrentUser() user: AuthenticatedUser, @Param('trackId') trackId: string) {
    await this.prisma.client.likedTrack.deleteMany({
      where: { userId: user.id, trackId },
    });
    return { liked: false };
  }

  @Get('albums')
  async getSavedAlbums(@CurrentUser() user: AuthenticatedUser) {
    const items = await this.prisma.client.savedAlbum.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { album: { include: { artist: true } } },
    });
    return items.map((s) => s.album);
  }

  @Post('albums/:albumId')
  async saveAlbum(@CurrentUser() user: AuthenticatedUser, @Param('albumId') albumId: string) {
    await this.prisma.client.savedAlbum.upsert({
      where: { userId_albumId: { userId: user.id, albumId } },
      create: { userId: user.id, albumId },
      update: {},
    });
    return { saved: true };
  }

  @Delete('albums/:albumId')
  async unsaveAlbum(@CurrentUser() user: AuthenticatedUser, @Param('albumId') albumId: string) {
    await this.prisma.client.savedAlbum.deleteMany({
      where: { userId: user.id, albumId },
    });
    return { saved: false };
  }

  @Get('artists')
  async getFollowedArtists(@CurrentUser() user: AuthenticatedUser) {
    const follows = await this.prisma.client.follow.findMany({
      where: { followerId: user.id, targetType: 'ARTIST' },
      include: { targetArtist: true },
      orderBy: { createdAt: 'desc' },
    });
    return follows.map((f) => f.targetArtist).filter(Boolean);
  }

  @Post('artists/:artistId')
  async followArtist(@CurrentUser() user: AuthenticatedUser, @Param('artistId') artistId: string) {
    await this.prisma.client.follow.upsert({
      where: {
        followerId_targetType_targetArtistId: {
          followerId: user.id,
          targetType: 'ARTIST',
          targetArtistId: artistId,
        },
      },
      create: {
        followerId: user.id,
        targetType: 'ARTIST',
        targetArtistId: artistId,
      },
      update: {},
    });
    return { following: true };
  }

  @Delete('artists/:artistId')
  async unfollowArtist(@CurrentUser() user: AuthenticatedUser, @Param('artistId') artistId: string) {
    await this.prisma.client.follow.deleteMany({
      where: { followerId: user.id, targetType: 'ARTIST', targetArtistId: artistId },
    });
    return { following: false };
  }

  @Get('recently-played')
  async getRecentlyPlayed(@CurrentUser() user: AuthenticatedUser) {
    const history = await this.prisma.client.listeningHistory.findMany({
      where: { userId: user.id },
      orderBy: { playedAt: 'desc' },
      take: 40,
      include: {
        track: {
          include: {
            artist: true,
            album: { select: { id: true, title: true, coverUrl: true } },
            lyrics: { select: { id: true } },
          },
        },
      },
    });

    const seen = new Set<string>();
    const unique = [];
    for (const item of history) {
      if (seen.has(item.trackId)) continue;
      seen.add(item.trackId);
      unique.push({
        ...item.track,
        coverUrl: item.track.coverUrl ?? item.track.album?.coverUrl ?? null,
        hasLyrics: Boolean(item.track.lyrics),
        playedAt: item.playedAt,
      });
    }
    return unique;
  }

  @Get('downloads')
  async getDownloads(@CurrentUser() user: AuthenticatedUser) {
    const entitlements = await this.subscriptions.getUserEntitlements(user.id);
    if (!entitlements.offlineDownloads) {
      throw new ForbiddenException('Offline downloads require a Premium subscription');
    }
    const items = await this.prisma.client.download.findMany({
      where: { userId: user.id },
      orderBy: { downloadedAt: 'desc' },
      include: {
        track: {
          include: {
            artist: true,
            album: { select: { id: true, title: true, coverUrl: true } },
          },
        },
      },
    });
    return items.map((d) => ({ ...d.track, downloadedAt: d.downloadedAt, quality: d.quality }));
  }

  @Post('downloads/:trackId')
  async addDownload(@CurrentUser() user: AuthenticatedUser, @Param('trackId') trackId: string) {
    const entitlements = await this.subscriptions.getUserEntitlements(user.id);
    if (!entitlements.offlineDownloads) {
      throw new ForbiddenException('Offline downloads require a Premium subscription');
    }
    await this.prisma.client.download.upsert({
      where: { userId_trackId: { userId: user.id, trackId } },
      create: { userId: user.id, trackId, quality: entitlements.maxAudioQuality },
      update: { downloadedAt: new Date() },
    });
    return { downloaded: true };
  }

  @Delete('downloads/:trackId')
  async removeDownload(@CurrentUser() user: AuthenticatedUser, @Param('trackId') trackId: string) {
    await this.prisma.client.download.deleteMany({
      where: { userId: user.id, trackId },
    });
    return { downloaded: false };
  }
}
