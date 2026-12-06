import { Controller, Get, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';

@Controller('api/v1/notifications')
export class NotificationsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  @UseGuards(AuthGuard)
  async list(@CurrentUser() user: AuthenticatedUser) {
    const items = await this.prisma.client.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const unreadCount = items.filter((n) => !n.isRead).length;
    return { items, unreadCount };
  }

  @Patch(':id/read')
  @UseGuards(AuthGuard)
  async markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.prisma.client.notification.updateMany({
      where: { id, userId: user.id },
      data: { isRead: true },
    });
    return { updated: true };
  }

  @Post('read-all')
  @UseGuards(AuthGuard)
  async markAllRead(@CurrentUser() user: AuthenticatedUser) {
    await this.prisma.client.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true },
    });
    return { updated: true };
  }
}
