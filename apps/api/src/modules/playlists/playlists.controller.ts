import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { PrismaService } from '../../common/prisma.service.js';
import { StorageService } from '../../common/storage.service.js';
import { AuthGuard, CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import {
  addCollaboratorSchema,
  addTrackToPlaylistSchema,
  createPlaylistSchema,
  reorderPlaylistTracksSchema,
  updatePlaylistSchema,
} from '@sonora/validation';
import { z } from 'zod';

type CreatePlaylistDto = z.infer<typeof createPlaylistSchema>;
type UpdatePlaylistDto = z.infer<typeof updatePlaylistSchema>;
type AddTrackDto = z.infer<typeof addTrackToPlaylistSchema>;
type ReorderDto = z.infer<typeof reorderPlaylistTracksSchema>;
type AddCollabDto = z.infer<typeof addCollaboratorSchema>;

@Controller('api/v1/playlists')
export class PlaylistsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StorageService) private readonly storage: StorageService
  ) {}

  private async assertCanEdit(playlistId: string, userId: string) {
    const playlist = await this.prisma.client.playlist.findUnique({
      where: { id: playlistId },
      include: { collaborators: true },
    });
    if (!playlist) throw new NotFoundException('Playlist not found');

    const isOwner = playlist.ownerId === userId;
    const isCollab =
      playlist.isCollaborative &&
      playlist.collaborators.some((c) => c.userId === userId && c.canEdit);

    if (!isOwner && !isCollab) {
      throw new ForbiddenException('You do not have permission to edit this playlist');
    }
    return playlist;
  }

  @Get()
  @UseGuards(OptionalAuthGuard)
  async list(@CurrentUser() user: AuthenticatedUser | null) {
    const items = await this.prisma.client.playlist.findMany({
      where: user
        ? {
            OR: [
              { isPublic: true },
              { ownerId: user.id },
              { collaborators: { some: { userId: user.id } } },
            ],
          }
        : { isPublic: true },
      orderBy: [{ isFeatured: 'desc' }, { updatedAt: 'desc' }],
      include: {
        owner: { select: { id: true, name: true, username: true, image: true } },
        _count: { select: { tracks: true, followers: true } },
      },
      take: 40,
    });

    return items.map((p) => ({
      ...p,
      trackCount: p._count.tracks,
      followerCount: p._count.followers,
    }));
  }

  @Post()
  @UseGuards(AuthGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPlaylistSchema)) body: CreatePlaylistDto
  ) {
    const created = await this.prisma.client.playlist.create({
      data: {
        name: body.name,
        description: body.description,
        isPublic: body.isPublic,
        isCollaborative: body.isCollaborative,
        ownerId: user.id,
      },
      include: {
        owner: { select: { id: true, name: true, username: true, image: true } },
        _count: { select: { tracks: true, followers: true } },
      },
    });
    return {
      ...created,
      trackCount: created._count.tracks,
      followerCount: created._count.followers,
    };
  }

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  async getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser | null) {
    const playlist = await this.prisma.client.playlist.findFirst({
      where: { OR: [{ id }, { shareCode: id }] },
      include: {
        owner: { select: { id: true, name: true, username: true, image: true } },
        collaborators: {
          include: { user: { select: { id: true, name: true, username: true, image: true } } },
        },
        tracks: {
          orderBy: { position: 'asc' },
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
        },
        _count: { select: { followers: true } },
      },
    });
    if (!playlist) throw new NotFoundException('Playlist not found');

    const isOwner = user?.id === playlist.ownerId;
    const isCollab = Boolean(user && playlist.collaborators.some((c) => c.userId === user.id));
    if (!playlist.isPublic && !isOwner && !isCollab) {
      throw new ForbiddenException('This playlist is private');
    }

    const isFollowing = user
      ? Boolean(
          await this.prisma.client.follow.findFirst({
            where: {
              followerId: user.id,
              targetType: 'PLAYLIST',
              targetPlaylistId: playlist.id,
            },
          })
        )
      : false;

    const likedSet = user
      ? new Set(
          (
            await this.prisma.client.likedTrack.findMany({
              where: {
                userId: user.id,
                trackId: { in: playlist.tracks.map((pt) => pt.trackId) },
              },
              select: { trackId: true },
            })
          ).map((l) => l.trackId)
        )
      : new Set<string>();

    return {
      ...playlist,
      followerCount: playlist._count.followers,
      trackCount: playlist.tracks.length,
      isFollowing,
      canEdit: isOwner || (playlist.isCollaborative && isCollab),
      tracks: playlist.tracks.map((pt) => ({
        playlistTrackId: pt.id,
        position: pt.position,
        addedAt: pt.addedAt,
        ...pt.track,
        coverUrl: pt.track.coverUrl ?? pt.track.album?.coverUrl ?? null,
        genres: pt.track.genres.map((g) => g.genre),
        isLiked: likedSet.has(pt.track.id),
        hasLyrics: Boolean(pt.track.lyrics),
      })),
    };
  }

  @Patch(':id')
  @UseGuards(AuthGuard)
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePlaylistSchema)) body: UpdatePlaylistDto
  ) {
    const playlist = await this.assertCanEdit(id, user.id);
    if (playlist.ownerId !== user.id) {
      throw new ForbiddenException('Only playlist owner can change metadata');
    }

    return this.prisma.client.$transaction(async (tx) => {
      if (body.expectedVersion !== undefined) {
        const res = await tx.playlist.updateMany({
          where: { id: playlist.id, version: body.expectedVersion },
          data: {
            name: body.name,
            description: body.description,
            isPublic: body.isPublic,
            isCollaborative: body.isCollaborative,
            version: { increment: 1 },
          },
        });
        if (res.count === 0) {
          throw new ConflictException('Playlist was modified concurrently; please refresh');
        }
        return tx.playlist.findUnique({ where: { id: playlist.id } });
      }

      return tx.playlist.update({
        where: { id: playlist.id },
        data: {
          name: body.name,
          description: body.description,
          isPublic: body.isPublic,
          isCollaborative: body.isCollaborative,
          version: { increment: 1 },
        },
      });
    });
  }

  @Delete(':id')
  @UseGuards(AuthGuard)
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const playlist = await this.prisma.client.playlist.findUnique({ where: { id } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    if (playlist.ownerId !== user.id && user.role !== 'ADMIN') {
      throw new ForbiddenException('Only playlist owner can delete this playlist');
    }
    await this.prisma.client.playlist.delete({ where: { id } });
    return { deleted: true };
  }

  @Post(':id/cover')
  @UseGuards(AuthGuard)
  async uploadCover(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: FastifyRequest
  ) {
    await this.assertCanEdit(id, user.id);
    const file = await req.file();
    if (!file) throw new BadRequestException('No cover file uploaded');

    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
    if (!allowed.has(file.mimetype)) throw new BadRequestException('Unsupported image format');

    const buffer = await file.toBuffer();
    if (buffer.length > 5 * 1024 * 1024) throw new BadRequestException('Cover exceeds 5MB');

    const ext = file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const fileName = `playlist-${id}-${Date.now()}.${ext}`;
    await this.storage.putObject(`artwork/${fileName}`, buffer, file.mimetype);
    const coverUrl = `/api/v1/streaming/artwork/${fileName}`;

    await this.prisma.client.playlist.update({
      where: { id },
      data: { coverUrl, version: { increment: 1 } },
    });
    return { coverUrl };
  }

  @Post(':id/tracks')
  @UseGuards(AuthGuard)
  async addTrack(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addTrackToPlaylistSchema)) body: AddTrackDto
  ) {
    await this.assertCanEdit(id, user.id);

    return this.prisma.client.$transaction(async (tx) => {
      const duplicate = await tx.playlistTrack.findUnique({
        where: { playlistId_trackId: { playlistId: id, trackId: body.trackId } },
      });
      if (duplicate) {
        throw new ConflictException('Track is already in this playlist');
      }

      const maxPos = await tx.playlistTrack.aggregate({
        where: { playlistId: id },
        _max: { position: true },
      });
      const nextPos = body.position ?? (maxPos._max.position ?? -1) + 1;

      const added = await tx.playlistTrack.create({
        data: {
          playlistId: id,
          trackId: body.trackId,
          position: nextPos,
          addedById: user.id,
        },
      });
      await tx.playlist.update({
        where: { id },
        data: { version: { increment: 1 } },
      });
      return added;
    });
  }

  @Delete(':id/tracks/:trackId')
  @UseGuards(AuthGuard)
  async removeTrack(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('trackId') trackId: string
  ) {
    await this.assertCanEdit(id, user.id);

    await this.prisma.client.$transaction(async (tx) => {
      await tx.playlistTrack.deleteMany({
        where: { playlistId: id, trackId },
      });
      const remaining = await tx.playlistTrack.findMany({
        where: { playlistId: id },
        orderBy: { position: 'asc' },
      });
      for (let i = 0; i < remaining.length; i++) {
        await tx.playlistTrack.update({
          where: { id: remaining[i]!.id },
          data: { position: i },
        });
      }
      await tx.playlist.update({
        where: { id },
        data: { version: { increment: 1 } },
      });
    });

    return { removed: true };
  }

  @Patch(':id/tracks/reorder')
  @UseGuards(AuthGuard)
  async reorderTracks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reorderPlaylistTracksSchema)) body: ReorderDto
  ) {
    const playlist = await this.assertCanEdit(id, user.id);

    return this.prisma.client.$transaction(async (tx) => {
      if (body.expectedVersion !== undefined && playlist.version !== body.expectedVersion) {
        throw new ConflictException('Playlist was updated by another user; refresh and retry');
      }

      for (let idx = 0; idx < body.trackIds.length; idx++) {
        await tx.playlistTrack.updateMany({
          where: { playlistId: id, trackId: body.trackIds[idx]! },
          data: { position: idx },
        });
      }

      const updated = await tx.playlist.update({
        where: { id },
        data: { version: { increment: 1 } },
      });

      return { version: updated.version };
    });
  }

  @Post(':id/collaborators')
  @UseGuards(AuthGuard)
  async addCollaborator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addCollabDtoSchema())) body: AddCollabDto
  ) {
    const playlist = await this.prisma.client.playlist.findUnique({ where: { id } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    if (playlist.ownerId !== user.id) {
      throw new ForbiddenException('Only owner can manage collaborators');
    }

    await this.prisma.client.playlist.update({
      where: { id },
      data: { isCollaborative: true },
    });

    return this.prisma.client.playlistCollaborator.upsert({
      where: { playlistId_userId: { playlistId: id, userId: body.userId } },
      create: { playlistId: id, userId: body.userId, canEdit: body.canEdit },
      update: { canEdit: body.canEdit },
    });
  }

  @Delete(':id/collaborators/:userId')
  @UseGuards(AuthGuard)
  async removeCollaborator(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('userId') targetUserId: string
  ) {
    const playlist = await this.prisma.client.playlist.findUnique({ where: { id } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    if (playlist.ownerId !== user.id) {
      throw new ForbiddenException('Only owner can remove collaborators');
    }
    await this.prisma.client.playlistCollaborator.deleteMany({
      where: { playlistId: id, userId: targetUserId },
    });
    return { removed: true };
  }

  @Post(':id/follow')
  @UseGuards(AuthGuard)
  async follow(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.prisma.client.follow.upsert({
      where: {
        followerId_targetType_targetPlaylistId: {
          followerId: user.id,
          targetType: 'PLAYLIST',
          targetPlaylistId: id,
        },
      },
      create: {
        followerId: user.id,
        targetType: 'PLAYLIST',
        targetPlaylistId: id,
      },
      update: {},
    });
    return { following: true };
  }

  @Delete(':id/follow')
  @UseGuards(AuthGuard)
  async unfollow(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.prisma.client.follow.deleteMany({
      where: { followerId: user.id, targetType: 'PLAYLIST', targetPlaylistId: id },
    });
    return { following: false };
  }
}

function addCollabDtoSchema() {
  return addCollaboratorSchema;
}
