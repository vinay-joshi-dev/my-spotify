import { Controller, Get, Inject, Post, UseGuards } from '@nestjs/common';
import { SubscriptionService } from './subscription.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';

@Controller('api/v1/subscriptions')
export class SubscriptionController {
  constructor(@Inject(SubscriptionService) private readonly subscriptionService: SubscriptionService) {}

  @Get('plans')
  getPlans() {
    return this.subscriptionService.getPlans();
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async getMySubscription(@CurrentUser() user: AuthenticatedUser) {
    const [subscription, entitlements] = await Promise.all([
      this.subscriptionService.getActiveSubscription(user.id),
      this.subscriptionService.getUserEntitlements(user.id),
    ]);
    return { subscription, entitlements };
  }

  @Post('cancel')
  @UseGuards(AuthGuard)
  async cancel(@CurrentUser() user: AuthenticatedUser) {
    return this.subscriptionService.cancelSubscription(user.id);
  }

  @Post('resume')
  @UseGuards(AuthGuard)
  async resume(@CurrentUser() user: AuthenticatedUser) {
    return this.subscriptionService.resumeSubscription(user.id);
  }
}
