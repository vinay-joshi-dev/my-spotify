import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import path from 'node:path';
import { PrismaService } from '../../common/prisma.service.js';
import { StorageService } from '../../common/storage.service.js';
import { SubscriptionService } from '../subscription/subscription.service.js';
import { ExternalCatalogService } from '../tracks/external-catalog.service.js';
import { CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import type { AudioQuality } from '@sonora/shared';

const QUALITY_RANK: Record<AudioQuality, number> = {
  STANDARD: 1,
  HIGH: 2,
  LOSSLESS: 3,
};

@Controller('api/v1/streaming')
export class StreamingController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(SubscriptionService) private readonly subscriptions: SubscriptionService,
    @Inject(ExternalCatalogService) private readonly externalCatalog: ExternalCatalogService
  ) {}

  @Get('tracks/:trackId/url')
  @UseGuards(OptionalAuthGuard)
  async getSignedStreamUrl(
    @Param('trackId') trackId: string,
    @Query('quality') requestedQuality: AudioQuality = 'STANDARD',
    @Query('format') requestedFormat: 'hls' | 'audio' = 'audio',
    @CurrentUser() user: AuthenticatedUser | null,
    @Req() req: FastifyRequest
  ) {
    const track = await this.prisma.client.track.findUnique({
      where: { id: trackId },
      include: { renditions: true },
    });
    if (!track || !track.isPublished) {
      throw new NotFoundException('Track not found');
    }
    if (!track.isLicensed) {
      throw new ForbiddenException('Track is not licensed for streaming');
    }

    if (track.sourceKey?.startsWith('audius:')) {
      const audiusId = track.sourceKey.slice('audius:'.length);
      const directUrl = await this.externalCatalog.resolveAudiusStreamUrl(audiusId);
      const expiresAt = new Date(Date.now() + 900 * 1000).toISOString();
      return {
        trackId: track.id,
        quality: 'HIGH' as AudioQuality,
        requestedQuality: requestedQuality,
        format: 'audio' as const,
        url: directUrl,
        expiresAt,
        mimeType: 'audio/mpeg',
      };
    }

    // Server-side entitlement check
    const entitlements = await this.subscriptions.getUserEntitlements(user?.id ?? null);
    const normalizedReq: AudioQuality =
      requestedQuality === 'LOSSLESS' || requestedQuality === 'HIGH' ? requestedQuality : 'STANDARD';

    const effectiveQuality: AudioQuality =
      QUALITY_RANK[normalizedReq] <= QUALITY_RANK[entitlements.maxAudioQuality]
        ? normalizedReq
        : entitlements.maxAudioQuality;

    // Pick best matching rendition or fallback to track audioKey
    let storageKey = track.audioKey;
    let format: 'hls' | 'audio' = 'audio';
    let mimeType = 'audio/wav';

    if (requestedFormat === 'hls' && track.hlsManifestKey) {
      storageKey = track.hlsManifestKey;
      format = 'hls';
      mimeType = 'application/vnd.apple.mpegurl';
    } else {
      const rendition =
        track.renditions.find((r) => r.quality === effectiveQuality && r.format !== 'hls') ??
        track.renditions.find((r) => r.format !== 'hls');
      if (rendition) {
        storageKey = rendition.storageKey;
        mimeType =
          rendition.format === 'mp3'
            ? 'audio/mpeg'
            : rendition.format === 'aac'
              ? 'audio/aac'
              : 'audio/wav';
      }
    }

    if (!storageKey) {
      throw new NotFoundException('No audio rendition available for this track');
    }

    const ttl = Number(process.env.STREAM_URL_TTL_SECONDS || 900);
    const { token, expiresAt } = this.storage.signStreamToken(
      {
        trackId: track.id,
        userId: user?.id ?? null,
        quality: effectiveQuality,
        key: storageKey,
      },
      ttl
    );

    const protocol = req.protocol || 'http';
    const host = req.headers.host || 'localhost:4000';
    const baseApiUrl = process.env.API_URL || `${protocol}://${host}`;
    const url = this.storage.buildSignedPlayUrl(token, baseApiUrl);

    return {
      trackId: track.id,
      quality: effectiveQuality,
      requestedQuality: normalizedReq,
      format,
      url,
      expiresAt,
      mimeType,
    };
  }

  @Get('episodes/:episodeId/url')
  @UseGuards(OptionalAuthGuard)
  async getEpisodeStreamUrl(
    @Param('episodeId') episodeId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Req() req: FastifyRequest
  ) {
    const episode = await this.prisma.client.episode.findUnique({ where: { id: episodeId } });
    if (!episode || !episode.audioKey) {
      throw new NotFoundException('Episode audio not found');
    }
    const ttl = Number(process.env.STREAM_URL_TTL_SECONDS || 900);
    const { token, expiresAt } = this.storage.signStreamToken(
      {
        trackId: episode.id,
        userId: user?.id ?? null,
        quality: 'STANDARD',
        key: episode.audioKey,
      },
      ttl
    );
    const baseApiUrl = process.env.API_URL || `${req.protocol || 'http'}://${req.headers.host || 'localhost:4000'}`;
    return {
      trackId: episode.id,
      quality: 'STANDARD' as AudioQuality,
      format: 'audio' as const,
      url: this.storage.buildSignedPlayUrl(token, baseApiUrl),
      expiresAt,
      mimeType: 'audio/wav',
    };
  }

  @Get('play')
  async streamAudio(
    @Query('token') token: string | undefined,
    @Headers('range') rangeHeader: string | undefined,
    @Res() reply: FastifyReply
  ) {
    if (!token) {
      throw new BadRequestException('Missing stream token');
    }
    const payload = this.storage.verifyStreamToken(token);
    if (!payload) {
      throw new ForbiddenException('Invalid or expired stream token');
    }

    const stat = await this.storage.statObject(payload.key);
    if (!stat) {
      throw new NotFoundException('Audio asset not found in storage');
    }

    const ext = path.extname(payload.key).toLowerCase();
    const contentType =
      ext === '.mp3'
        ? 'audio/mpeg'
        : ext === '.aac' || ext === '.m4a'
          ? 'audio/aac'
          : ext === '.m3u8'
            ? 'application/vnd.apple.mpegurl'
            : ext === '.ts'
              ? 'video/mp2t'
              : 'audio/wav';

    const fileSize = stat.size;
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Cache-Control', 'private, max-age=300');
    reply.header('Content-Type', contentType);

    if (rangeHeader && fileSize > 0) {
      const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
        if (start >= fileSize || start > end) {
          reply.code(416);
          reply.header('Content-Range', `bytes */${fileSize}`);
          return reply.send();
        }
        const chunkSize = end - start + 1;
        const stream = await this.storage.getObjectStream(payload.key, { start, end });
        reply.code(206);
        reply.header('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        reply.header('Content-Length', chunkSize);
        return reply.send(stream);
      }
    }

    const stream = await this.storage.getObjectStream(payload.key);
    reply.code(200);
    if (fileSize > 0) {
      reply.header('Content-Length', fileSize);
    }
    return reply.send(stream);
  }

  @Get('artwork/:fileName')
  async serveArtwork(@Param('fileName') fileName: string, @Res() reply: FastifyReply) {
    const safeName = path.basename(fileName);
    const key = `artwork/${safeName}`;
    const stat = await this.storage.statObject(key);
    if (!stat) {
      throw new NotFoundException('Artwork not found');
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType =
      ext === '.svg'
        ? 'image/svg+xml'
        : ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';

    const stream = await this.storage.getObjectStream(key);
    reply.header('Content-Type', contentType);
    reply.header('Cache-Control', 'public, max-age=86400, immutable');
    return reply.send(stream);
  }
}
