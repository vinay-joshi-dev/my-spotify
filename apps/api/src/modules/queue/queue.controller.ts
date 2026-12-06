import { BadRequestException, Body, Controller, Delete, Get, Inject, Param, Post, Put, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { SubscriptionService } from '../subscription/subscription.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import { queueAddSchema, queueUpdateSchema } from '@sonora/validation';
import { z } from 'zod';

type QueueUpdateDto = z.infer<typeof queueUpdateSchema>;
type QueueAddDto = z.infer<typeof queueAddSchema>;

@Controller('api/v1/queue')
@UseGuards(AuthGuard)
export class QueueController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SubscriptionService) private readonly subscriptions: SubscriptionService
  ) {}

  private async ensureQueue(userId: string) {
    return this.prisma.client.queue.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  @Get()
  async getQueue(@CurrentUser() user: AuthenticatedUser) {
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
    return queue?.items ?? [];
  }

  @Put()
  async replaceQueue(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(queueUpdateSchema)) body: QueueUpdateDto
  ) {
    const entitlements = await this.subscriptions.getUserEntitlements(user.id);
    if (body.trackIds.length > entitlements.maxQueueItems) {
      throw new BadRequestException(`Queue limit exceeded (${entitlements.maxQueueItems})`);
    }
    const queue = await this.ensureQueue(user.id);

    await this.prisma.client.$transaction(async (tx) => {
      await tx.queueItem.deleteMany({ where: { queueId: queue.id } });
      if (body.trackIds.length > 0) {
        await tx.queueItem.createMany({
          data: body.trackIds.map((trackId, idx) => ({
            queueId: queue.id,
            trackId,
            position: idx,
          })),
        });
      }
    });

    return this.getQueue(user);
  }

  @Post('items')
  async addItem(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(queueAddSchema)) body: QueueAddDto
  ) {
    const queue = await this.ensureQueue(user.id);
    const items = await this.prisma.client.queueItem.findMany({
      where: { queueId: queue.id },
      orderBy: { position: 'asc' },
    });

    const entitlements = await this.subscriptions.getUserEntitlements(user.id);
    if (items.length >= entitlements.maxQueueItems) {
      throw new BadRequestException(`Queue limit reached (${entitlements.maxQueueItems})`);
    }

    if (body.insertNext && items.length > 0) {
      await this.prisma.client.$transaction(async (tx) => {
        for (const item of items) {
          await tx.queueItem.update({
            where: { id: item.id },
            data: { position: item.position + 1 },
          });
        }
        await tx.queueItem.create({
          data: { queueId: queue.id, trackId: body.trackId, position: 0 },
        });
      });
    } else {
      await this.prisma.client.queueItem.create({
        data: { queueId: queue.id, trackId: body.trackId, position: items.length },
      });
    }

    return this.getQueue(user);
  }

  @Delete('items/:itemId')
  async removeItem(@CurrentUser() user: AuthenticatedUser, @Param('itemId') itemId: string) {
    const queue = await this.ensureQueue(user.id);
    await this.prisma.client.queueItem.deleteMany({
      where: { id: itemId, queueId: queue.id },
    });
    return this.getQueue(user);
  }
}
