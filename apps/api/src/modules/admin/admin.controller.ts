import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { PrismaService } from '../../common/prisma.service.js';
import { StorageService } from '../../common/storage.service.js';
import { QueueProducerService } from '../../common/queue-producer.service.js';
import { AuthGuard, CurrentUser, Roles, RolesGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import {
  bulkIdsSchema,
  createAlbumSchema,
  createArtistSchema,
  createGenreSchema,
  createTrackSchema,
  paginationSchema,
  updateUserRoleSchema,
} from '@sonora/validation';
import { slugify } from '@sonora/shared';
import { z } from 'zod';
import path from 'node:path';

type CreateArtistDto = z.infer<typeof createArtistSchema>;
type CreateAlbumDto = z.infer<typeof createAlbumSchema>;
type CreateTrackDto = z.infer<typeof createTrackSchema>;
type CreateGenreDto = z.infer<typeof createGenreSchema>;
type UpdateRoleDto = z.infer<typeof updateUserRoleSchema>;
type BulkIdsDto = z.infer<typeof bulkIdsSchema>;

@Controller('api/v1/admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN', 'MODERATOR')
export class AdminController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(QueueProducerService) private readonly queueProducer: QueueProducerService
  ) {}

  private async logAudit(actorId: string, action: string, entityType: string, entityId?: string, details?: object) {
    await this.prisma.client.adminAuditLog.create({
      data: {
        actorId,
        action,
        entityType,
        entityId,
        details: details as object | undefined,
      },
    });
  }

  @Get('analytics/overview')
  async getAnalyticsOverview() {
    const [
      totalUsers,
      totalTracks,
      totalAlbums,
      totalArtists,
      totalPlaylists,
      activePremiumSubs,
      revenueAgg,
      totalStreams,
      topTracks,
      recentPayments,
      uploadJobs,
    ] = await Promise.all([
      this.prisma.client.user.count(),
      this.prisma.client.track.count(),
      this.prisma.client.album.count(),
      this.prisma.client.artist.count(),
      this.prisma.client.playlist.count(),
      this.prisma.client.subscription.count({
        where: { status: 'ACTIVE', tier: { not: 'FREE' } },
      }),
      this.prisma.client.payment.aggregate({
        where: { status: 'SUCCEEDED' },
        _sum: { amount: true },
      }),
      this.prisma.client.playbackEvent.count({ where: { eventType: 'PLAY' } }),
      this.prisma.client.track.findMany({
        orderBy: { playCount: 'desc' },
        take: 5,
        include: { artist: { select: { name: true } } },
      }),
      this.prisma.client.payment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { user: { select: { email: true, name: true } } },
      }),
      this.prisma.client.uploadJob.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { track: { select: { title: true } } },
      }),
    ]);

    return {
      metrics: {
        totalUsers,
        totalTracks,
        totalAlbums,
        totalArtists,
        totalPlaylists,
        activePremiumSubs,
        totalRevenueCents: revenueAgg._sum.amount ?? 0,
        totalStreams,
      },
      topTracks,
      recentPayments,
      uploadJobs,
    };
  }

  @Get('users')
  async listUsers(
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('q') q?: string
  ) {
    const { page, limit } = paginationSchema.parse({ page: pageRaw, limit: limitRaw });
    const where = q
      ? {
          OR: [
            { email: { contains: q, mode: 'insensitive' as const } },
            { name: { contains: q, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.client.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          role: true,
          isBanned: true,
          createdAt: true,
          subscriptions: {
            where: { status: 'ACTIVE' },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.client.user.count({ where }),
    ]);

    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  @Patch('users/:id/role')
  @Roles('ADMIN')
  async updateUserRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserRoleSchema)) body: UpdateRoleDto
  ) {
    const updated = await this.prisma.client.user.update({
      where: { id },
      data: { role: body.role },
      select: { id: true, email: true, role: true },
    });
    await this.logAudit(actor.id, 'UPDATE_USER_ROLE', 'USER', id, { role: body.role });
    return updated;
  }

  @Patch('users/:id/ban')
  async toggleBan(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { isBanned: boolean }
  ) {
    const updated = await this.prisma.client.user.update({
      where: { id },
      data: { isBanned: Boolean(body.isBanned) },
      select: { id: true, email: true, isBanned: true },
    });
    await this.logAudit(actor.id, body.isBanned ? 'BAN_USER' : 'UNBAN_USER', 'USER', id);
    return updated;
  }

  @Get('tracks')
  async listTracks(@Query('page') pageRaw?: string, @Query('limit') limitRaw?: string) {
    const { page, limit } = paginationSchema.parse({ page: pageRaw, limit: limitRaw });
    const [items, total] = await Promise.all([
      this.prisma.client.track.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          artist: { select: { id: true, name: true } },
          album: { select: { id: true, title: true } },
          renditions: true,
        },
      }),
      this.prisma.client.track.count(),
    ]);
    return { data: items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  @Post('tracks')
  async createTrack(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTrackSchema)) body: CreateTrackDto
  ) {
    const slug = `${slugify(body.title)}-${Date.now().toString(36)}`;
    const track = await this.prisma.client.track.create({
      data: {
        title: body.title,
        slug,
        artistId: body.artistId,
        albumId: body.albumId ?? null,
        durationSec: body.durationSec,
        trackNumber: body.trackNumber,
        explicit: body.explicit,
        mood: body.mood,
        bpm: body.bpm,
        energy: body.energy ?? 0.5,
        valence: body.valence ?? 0.5,
        danceability: body.danceability ?? 0.5,
        isPublished: body.isPublished,
        embedding: [
          body.energy ?? 0.5,
          body.valence ?? 0.5,
          body.danceability ?? 0.5,
          0.3,
          (body.bpm ?? 120) / 200,
          0.5,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ],
        genres: body.genreIds.length
          ? { create: body.genreIds.map((genreId) => ({ genreId })) }
          : undefined,
        lyrics: body.lyricsLrc
          ? {
              create: {
                lrcText: body.lyricsLrc,
                plainText: body.lyricsLrc.replace(/\[.*?\]\s*/g, ''),
                isSynced: /\[\d{2}:\d{2}/.test(body.lyricsLrc),
              },
            }
          : undefined,
      },
    });
    await this.logAudit(actor.id, 'CREATE_TRACK', 'TRACK', track.id, { title: track.title });
    return track;
  }

  @Post('tracks/bulk')
  async bulkTracks(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(bulkIdsSchema)) body: BulkIdsDto
  ) {
    if (body.action === 'DELETE') {
      await this.prisma.client.track.deleteMany({ where: { id: { in: body.ids } } });
    } else {
      await this.prisma.client.track.updateMany({
        where: { id: { in: body.ids } },
        data: { isPublished: body.action === 'PUBLISH' },
      });
    }
    await this.logAudit(actor.id, `BULK_${body.action}_TRACKS`, 'TRACK', undefined, { count: body.ids.length });
    return { updated: body.ids.length };
  }

  @Delete('tracks/:id')
  async deleteTrack(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    await this.prisma.client.track.delete({ where: { id } });
    await this.logAudit(actor.id, 'DELETE_TRACK', 'TRACK', id);
    return { deleted: true };
  }

  @Post('uploads/audio')
  async uploadTrackAudio(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('trackId') trackId: string | undefined,
    @Req() req: FastifyRequest
  ) {
    if (!trackId) throw new BadRequestException('trackId query param is required');
    const track = await this.prisma.client.track.findUnique({ where: { id: trackId } });
    if (!track) throw new NotFoundException('Track not found');

    const file = await req.file();
    if (!file) throw new BadRequestException('No audio file uploaded');

    const allowed = new Set([
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/flac',
      'audio/aac',
      'audio/ogg',
      'audio/mp4',
    ]);
    if (!allowed.has(file.mimetype)) {
      throw new BadRequestException(`Unsupported audio MIME type: ${file.mimetype}`);
    }

    const buffer = await file.toBuffer();
    if (buffer.length === 0 || buffer.length > 100 * 1024 * 1024) {
      throw new BadRequestException('Audio file must be between 1 byte and 100MB');
    }

    const ext = path.extname(file.filename || '.wav') || '.wav';
    const originalKey = `originals/${track.id}-${Date.now()}${ext}`;
    await this.storage.putObject(originalKey, buffer, file.mimetype);

    const job = await this.prisma.client.uploadJob.create({
      data: {
        trackId: track.id,
        uploadedBy: actor.id,
        originalKey,
        status: 'PENDING',
        progress: 10,
      },
    });

    await this.prisma.client.track.update({
      where: { id: track.id },
      data: { sourceKey: originalKey, audioKey: originalKey },
    });

    const queued = await this.queueProducer.enqueueAudioTranscode({
      uploadJobId: job.id,
      trackId: track.id,
      originalKey,
    });

    if (!queued) {
      // Mark playable directly with uploaded rendition when Redis worker is offline
      await this.prisma.client.trackRendition.upsert({
        where: {
          trackId_quality_format: {
            trackId: track.id,
            quality: 'STANDARD',
            format: ext.replace('.', ''),
          },
        },
        create: {
          trackId: track.id,
          quality: 'STANDARD',
          format: ext.replace('.', ''),
          bitrate: 192,
          storageKey: originalKey,
          sizeBytes: buffer.length,
        },
        update: { storageKey: originalKey, sizeBytes: buffer.length },
      });
    }

    await this.logAudit(actor.id, 'UPLOAD_AUDIO', 'UPLOAD_JOB', job.id, {
      trackId: track.id,
      queued,
    });

    return { job, queued };
  }

  @Get('uploads')
  async listUploads() {
    return this.prisma.client.uploadJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        track: { select: { id: true, title: true } },
        uploader: { select: { id: true, email: true } },
      },
    });
  }

  @Post('uploads/:jobId/retry')
  async retryUpload(@CurrentUser() actor: AuthenticatedUser, @Param('jobId') jobId: string) {
    const job = await this.prisma.client.uploadJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Upload job not found');

    await this.prisma.client.uploadJob.update({
      where: { id: job.id },
      data: { status: 'PENDING', progress: 0, errorMsg: null },
    });

    const queued = await this.queueProducer.enqueueAudioTranscode({
      uploadJobId: job.id,
      trackId: job.trackId,
      originalKey: job.originalKey,
    });
    await this.logAudit(actor.id, 'RETRY_UPLOAD', 'UPLOAD_JOB', job.id, { queued });
    return { retried: true, queued };
  }

  @Post('artists')
  async createArtist(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createArtistSchema)) body: CreateArtistDto
  ) {
    const artist = await this.prisma.client.artist.create({
      data: {
        name: body.name,
        slug: `${slugify(body.name)}-${Date.now().toString(36)}`,
        bio: body.bio,
        imageUrl: body.imageUrl || null,
        bannerUrl: body.bannerUrl || null,
        verified: body.verified,
      },
    });
    await this.logAudit(actor.id, 'CREATE_ARTIST', 'ARTIST', artist.id);
    return artist;
  }

  @Post('albums')
  async createAlbum(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAlbumSchema)) body: CreateAlbumDto
  ) {
    const album = await this.prisma.client.album.create({
      data: {
        title: body.title,
        slug: `${slugify(body.title)}-${Date.now().toString(36)}`,
        artistId: body.artistId,
        albumType: body.albumType,
        releaseDate: new Date(body.releaseDate),
        coverUrl: body.coverUrl,
        label: body.label,
      },
    });
    await this.logAudit(actor.id, 'CREATE_ALBUM', 'ALBUM', album.id);
    return album;
  }

  @Get('genres')
  async listGenres() {
    return this.prisma.client.genre.findMany({ orderBy: { name: 'asc' } });
  }

  @Post('genres')
  async createGenre(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGenreSchema)) body: CreateGenreDto
  ) {
    const genre = await this.prisma.client.genre.create({
      data: {
        name: body.name,
        slug: slugify(body.name),
        description: body.description,
        colorHex: body.colorHex,
      },
    });
    await this.logAudit(actor.id, 'CREATE_GENRE', 'GENRE', genre.id);
    return genre;
  }

  @Get('playlists')
  async listAllPlaylists() {
    return this.prisma.client.playlist.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { tracks: true, followers: true } },
      },
    });
  }

  @Patch('playlists/:id/feature')
  async toggleFeaturePlaylist(@Param('id') id: string, @Body() body: { isFeatured: boolean }) {
    return this.prisma.client.playlist.update({
      where: { id },
      data: { isFeatured: Boolean(body.isFeatured) },
    });
  }

  @Get('audit-logs')
  async getAuditLogs() {
    return this.prisma.client.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { id: true, email: true, name: true, role: true } } },
    });
  }
}
