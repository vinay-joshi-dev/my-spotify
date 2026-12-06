import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  Body,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { PrismaService } from '../../common/prisma.service.js';
import { StorageService } from '../../common/storage.service.js';
import { SubscriptionService } from '../subscription/subscription.service.js';
import { AuthGuard, CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import { updateProfileSchema } from '@sonora/validation';
import { z } from 'zod';

type UpdateProfileDto = z.infer<typeof updateProfileSchema>;

@Controller('api/v1/users')
export class UsersController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(SubscriptionService) private readonly subscriptions: SubscriptionService
  ) {}

  @Get('me')
  @UseGuards(AuthGuard)
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    const [profile, entitlements, counts] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          image: true,
          bio: true,
          country: true,
          role: true,
          isProfilePublic: true,
          showListeningActivity: true,
          createdAt: true,
          preference: true,
        },
      }),
      this.subscriptions.getUserEntitlements(user.id),
      this.prisma.client.user.findUnique({
        where: { id: user.id },
        select: {
          _count: {
            select: {
              playlists: true,
              likedTracks: true,
              follows: true,
              followers: true,
            },
          },
        },
      }),
    ]);

    if (!profile) throw new NotFoundException('User not found');
    return {
      ...profile,
      entitlements,
      stats: counts?._count ?? { playlists: 0, likedTracks: 0, follows: 0, followers: 0 },
    };
  }

  @Patch('me')
  @UseGuards(AuthGuard)
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileDto
  ) {
    if (body.username) {
      const taken = await this.prisma.client.user.findFirst({
        where: { username: body.username, id: { not: user.id } },
      });
      if (taken) {
        throw new BadRequestException('Username is already taken');
      }
    }

    const updated = await this.prisma.client.user.update({
      where: { id: user.id },
      data: {
        name: body.name,
        username: body.username,
        bio: body.bio,
        country: body.country,
        isProfilePublic: body.isProfilePublic,
        showListeningActivity: body.showListeningActivity,
        preference:
          body.preferredQuality !== undefined ||
          body.crossfadeSeconds !== undefined ||
          body.explicitFilter !== undefined
            ? {
                upsert: {
                  create: {
                    preferredQuality: body.preferredQuality ?? 'STANDARD',
                    crossfadeSeconds: body.crossfadeSeconds ?? 0,
                    explicitFilter: body.explicitFilter ?? false,
                  },
                  update: {
                    preferredQuality: body.preferredQuality,
                    crossfadeSeconds: body.crossfadeSeconds,
                    explicitFilter: body.explicitFilter,
                  },
                },
              }
            : undefined,
      },
      include: { preference: true },
    });

    return updated;
  }

  @Post('me/avatar')
  @UseGuards(AuthGuard)
  async uploadAvatar(@CurrentUser() user: AuthenticatedUser, @Req() req: FastifyRequest) {
    const file = await req.file();
    if (!file) {
      throw new BadRequestException('No avatar image file uploaded');
    }
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
    if (!allowed.has(file.mimetype)) {
      throw new BadRequestException('Unsupported image format');
    }
    const buffer = await file.toBuffer();
    if (buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('Avatar exceeds 5MB limit');
    }

    const ext = file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const fileName = `avatar-${user.id}-${Date.now()}.${ext}`;
    await this.storage.putObject(`artwork/${fileName}`, buffer, file.mimetype);
    const imageUrl = `/api/v1/streaming/artwork/${fileName}`;

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { image: imageUrl },
    });

    return { image: imageUrl };
  }

  @Delete('me')
  @UseGuards(AuthGuard)
  async deleteAccount(@CurrentUser() user: AuthenticatedUser) {
    await this.prisma.client.user.delete({ where: { id: user.id } });
    return { deleted: true };
  }

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  async getPublicProfile(
    @Param('id') id: string,
    @CurrentUser() viewer: AuthenticatedUser | null
  ) {
    const profile = await this.prisma.client.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        username: true,
        image: true,
        bio: true,
        isProfilePublic: true,
        createdAt: true,
        playlists: {
          where: { isPublic: true },
          include: {
            _count: { select: { tracks: true, followers: true } },
            owner: { select: { id: true, name: true, username: true, image: true } },
          },
          orderBy: { updatedAt: 'desc' },
          take: 12,
        },
        _count: { select: { followers: true, follows: true, playlists: true } },
      },
    });

    if (!profile) throw new NotFoundException('User not found');
    if (!profile.isProfilePublic && viewer?.id !== profile.id) {
      throw new NotFoundException('This profile is private');
    }

    const isFollowing = viewer
      ? Boolean(
          await this.prisma.client.follow.findFirst({
            where: {
              followerId: viewer.id,
              targetType: 'USER',
              targetUserId: profile.id,
            },
          })
        )
      : false;

    return { ...profile, isFollowing };
  }
}
