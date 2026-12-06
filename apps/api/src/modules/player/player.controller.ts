import { Body, Controller, Get, Inject, Post, Put, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import { playbackEventSchema, playerStateSchema } from '@sonora/validation';
import { z } from 'zod';

type PlaybackEventDto = z.infer<typeof playbackEventSchema>;
type PlayerStateDto = z.infer<typeof playerStateSchema>;

@Controller('api/v1/player')
@UseGuards(AuthGuard)
export class PlayerController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('state')
  async getState(@CurrentUser() user: AuthenticatedUser) {
    const queue = await this.prisma.client.queue.findUnique({
      where: { userId: user.id },
      include: {
        items: {
          orderBy: { position: 'asc' },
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
    });
    return queue ?? {
      currentTrackId: null,
      positionSec: 0,
      isPlaying: false,
      shuffle: false,
      repeatMode: 'OFF',
      volume: 0.85,
      playbackSpeed: 1,
      items: [],
    };
  }

  @Put('state')
  async saveState(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(playerStateSchema)) body: PlayerStateDto
  ) {
    return this.prisma.client.queue.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        currentTrackId: body.currentTrackId ?? null,
        positionSec: body.positionSec,
        isPlaying: body.isPlaying,
        shuffle: body.shuffle,
        repeatMode: body.repeatMode,
        volume: body.volume,
        playbackSpeed: body.playbackSpeed,
      },
      update: {
        currentTrackId: body.currentTrackId ?? undefined,
        positionSec: body.positionSec,
        isPlaying: body.isPlaying,
        shuffle: body.shuffle,
        repeatMode: body.repeatMode,
        volume: body.volume,
        playbackSpeed: body.playbackSpeed,
      },
    });
  }

  @Post('events')
  async recordEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(playbackEventSchema)) body: PlaybackEventDto
  ) {
    const event = await this.prisma.client.playbackEvent.create({
      data: {
        userId: user.id,
        trackId: body.trackId,
        eventType: body.eventType,
        positionSec: body.positionSec,
        durationListenedSec: body.durationListenedSec,
        quality: body.quality,
        source: body.source,
      },
    });

    if (body.eventType === 'PLAY' || body.eventType === 'COMPLETE') {
      await this.prisma.client.$transaction([
        this.prisma.client.listeningHistory.create({
          data: {
            userId: user.id,
            trackId: body.trackId,
            durationSec: Math.round(body.durationListenedSec),
            completed: body.eventType === 'COMPLETE',
          },
        }),
        ...(body.eventType === 'PLAY'
          ? [
              this.prisma.client.track.update({
                where: { id: body.trackId },
                data: { playCount: { increment: 1 } },
              }),
            ]
          : []),
      ]);
    }

    return event;
  }
}
