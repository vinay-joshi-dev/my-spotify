import { Controller, Get, Inject, Module } from '@nestjs/common';
import { CommonModule } from './common/common.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { TracksModule } from './modules/tracks/tracks.module.js';
import { ArtistsModule } from './modules/artists/artists.module.js';
import { AlbumsModule } from './modules/albums/albums.module.js';
import { PlaylistsModule } from './modules/playlists/playlists.module.js';
import { LibraryModule } from './modules/library/library.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { PlayerModule } from './modules/player/player.module.js';
import { StreamingModule } from './modules/streaming/streaming.module.js';
import { QueueModule } from './modules/queue/queue.module.js';
import { LyricsModule } from './modules/lyrics/lyrics.module.js';
import { RecommendationsModule } from './modules/recommendations/recommendations.module.js';
import { SocialModule } from './modules/social/social.module.js';
import { SubscriptionModule } from './modules/subscription/subscription.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { PrismaService } from './common/prisma.service.js';

@Controller()
export class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('health')
  async health() {
    await this.prisma.client.$queryRaw`SELECT 1`;
    return { status: 'ok', service: 'sonora-api', timestamp: new Date().toISOString() };
  }
}

@Module({
  imports: [
    CommonModule,
    AuthModule,
    UsersModule,
    TracksModule,
    ArtistsModule,
    AlbumsModule,
    PlaylistsModule,
    LibraryModule,
    SearchModule,
    PlayerModule,
    StreamingModule,
    QueueModule,
    LyricsModule,
    RecommendationsModule,
    SocialModule,
    SubscriptionModule,
    PaymentsModule,
    NotificationsModule,
    AnalyticsModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
