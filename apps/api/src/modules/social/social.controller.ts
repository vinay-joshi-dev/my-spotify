import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import { createListeningSessionSchema } from '@sonora/validation';
import { z } from 'zod';

type CreateSessionDto = z.infer<typeof createListeningSessionSchema>;

@Controller('api/v1/social')
@UseGuards(AuthGuard)
export class SocialController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Post('follow/:userId')
  async followUser(@CurrentUser() user: AuthenticatedUser, @Param('userId') targetUserId: string) {
    if (user.id === targetUserId) {
      throw new BadRequestException('Cannot follow yourself');
    }
    await this.prisma.client.follow.upsert({
      where: {
        followerId_targetType_targetUserId: {
          followerId: user.id,
          targetType: 'USER',
          targetUserId,
        },
      },
      create: {
        followerId: user.id,
        targetType: 'USER',
        targetUserId,
      },
      update: {},
    });
    return { following: true };
  }

  @Delete('follow/:userId')
  async unfollowUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId') targetUserId: string
  ) {
    await this.prisma.client.follow.deleteMany({
      where: { followerId: user.id, targetType: 'USER', targetUserId },
    });
    return { following: false };
  }

  @Get('friends-activity')
  async friendsActivity(@CurrentUser() user: AuthenticatedUser) {
    const follows = await this.prisma.client.follow.findMany({
      where: { followerId: user.id, targetType: 'USER' },
      select: { targetUserId: true },
    });
    const friendIds = follows.map((f) => f.targetUserId).filter((id): id is string => Boolean(id));
    if (friendIds.length === 0) return [];

    const recent = await this.prisma.client.listeningHistory.findMany({
      where: {
        userId: { in: friendIds },
        user: { showListeningActivity: true },
      },
      orderBy: { playedAt: 'desc' },
      take: 30,
      include: {
        user: { select: { id: true, name: true, username: true, image: true } },
        track: {
          include: {
            artist: { select: { id: true, name: true } },
            album: { select: { id: true, title: true, coverUrl: true } },
          },
        },
      },
    });

    const seenUsers = new Set<string>();
    const activity = [];
    for (const item of recent) {
      if (seenUsers.has(item.userId)) continue;
      seenUsers.add(item.userId);
      activity.push({
        user: item.user,
        track: item.track,
        playedAt: item.playedAt,
      });
    }
    return activity;
  }

  @Post('sessions')
  async createSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createListeningSessionSchema)) body: CreateSessionDto
  ) {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const session = await this.prisma.client.listeningSession.create({
      data: {
        code,
        name: body.name,
        hostId: user.id,
        currentTrackId: body.trackId ?? null,
        members: {
          create: { userId: user.id },
        },
      },
      include: {
        host: { select: { id: true, name: true, image: true } },
        members: { include: { user: { select: { id: true, name: true, image: true } } } },
      },
    });
    return session;
  }

  @Get('sessions/:code')
  async getSession(@CurrentUser() user: AuthenticatedUser, @Param('code') code: string) {
    const session = await this.prisma.client.listeningSession.findUnique({
      where: { code: code.toUpperCase() },
      include: {
        host: { select: { id: true, name: true, image: true } },
        members: { include: { user: { select: { id: true, name: true, image: true } } } },
      },
    });
    if (!session || !session.isActive) {
      throw new NotFoundException('Listening session not found');
    }

    await this.prisma.client.listeningSessionMember.upsert({
      where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
      create: { sessionId: session.id, userId: user.id },
      update: {},
    });

    return session;
  }
}
