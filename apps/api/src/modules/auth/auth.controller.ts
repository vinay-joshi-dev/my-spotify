import { Controller, Delete, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from './auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('me')
  @UseGuards(AuthGuard)
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  async listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.client.session.findMany({
      where: { userId: user.id, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        ipAddress: true,
        userAgent: true,
      },
    });
  }

  @Delete('sessions/:id')
  @UseGuards(AuthGuard)
  async revokeSession(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.prisma.client.session.deleteMany({
      where: { id, userId: user.id },
    });
    return { revoked: true };
  }
}
