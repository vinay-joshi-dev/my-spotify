import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { RecommendationsService } from './recommendations.service.js';
import { CurrentUser, OptionalAuthGuard, type AuthenticatedUser } from '../auth/auth.guard.js';

@Controller('api/v1/recommendations')
export class RecommendationsController {
  constructor(@Inject(RecommendationsService) private readonly recommendations: RecommendationsService) {}

  @Get('home')
  @UseGuards(OptionalAuthGuard)
  async getHome(@CurrentUser() user: AuthenticatedUser | null) {
    return this.recommendations.getHomeFeed(user?.id ?? null);
  }

  @Get('discover-weekly')
  @UseGuards(OptionalAuthGuard)
  async getDiscoverWeekly(@CurrentUser() user: AuthenticatedUser | null) {
    return this.recommendations.getDiscoverWeekly(user?.id ?? null);
  }

  @Get('daily-mixes')
  @UseGuards(OptionalAuthGuard)
  async getDailyMixes(@CurrentUser() user: AuthenticatedUser | null) {
    return this.recommendations.getDailyMixes(user?.id ?? null);
  }

  @Get('radio/:seedType/:seedId')
  async getRadio(@Param('seedType') seedType: string, @Param('seedId') seedId: string) {
    return this.recommendations.getRadioQueue(seedType, seedId);
  }
}
