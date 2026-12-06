import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { SUBSCRIPTION_PLANS } from '@sonora/config';
import type { Entitlements, SubscriptionTier } from '@sonora/shared';

@Injectable()
export class SubscriptionService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  getPlans() {
    return Object.values(SUBSCRIPTION_PLANS);
  }

  async getActiveSubscription(userId: string) {
    const now = new Date();
    const sub = await this.prisma.client.subscription.findFirst({
      where: {
        userId,
        status: { in: ['ACTIVE', 'TRIALING'] },
        OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!sub) {
      return {
        id: null,
        tier: 'FREE' as SubscriptionTier,
        status: 'ACTIVE' as const,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: null,
      };
    }

    return sub;
  }

  async getUserEntitlements(userId: string | null): Promise<Entitlements> {
    if (!userId) {
      const plan = SUBSCRIPTION_PLANS.FREE;
      return {
        tier: 'FREE',
        isPremium: false,
        maxAudioQuality: plan.maxAudioQuality,
        offlineDownloads: plan.offlineDownloads,
        adFree: plan.adFree,
        collaborativeSessions: plan.collaborativeSessions,
        maxQueueItems: plan.maxQueueItems,
      };
    }

    const sub = await this.getActiveSubscription(userId);
    const tier = sub.tier as SubscriptionTier;
    const plan = SUBSCRIPTION_PLANS[tier] ?? SUBSCRIPTION_PLANS.FREE;

    return {
      tier,
      isPremium: tier !== 'FREE',
      maxAudioQuality: plan.maxAudioQuality,
      offlineDownloads: plan.offlineDownloads,
      adFree: plan.adFree,
      collaborativeSessions: plan.collaborativeSessions,
      maxQueueItems: plan.maxQueueItems,
    };
  }

  async activateSubscription(
    userId: string,
    tier: SubscriptionTier,
    provider: 'STRIPE' | 'RAZORPAY',
    providerSubId?: string
  ) {
    const periodDays = tier === 'PREMIUM_YEARLY' ? 365 : 30;
    const periodEnd = new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000);

    return this.prisma.client.$transaction(async (tx) => {
      await tx.subscription.updateMany({
        where: { userId, status: { in: ['ACTIVE', 'TRIALING'] } },
        data: { status: 'CANCELED', cancelAtPeriodEnd: false },
      });

      return tx.subscription.create({
        data: {
          userId,
          tier,
          status: 'ACTIVE',
          provider,
          providerSubId,
          currentPeriodStart: new Date(),
          currentPeriodEnd: periodEnd,
        },
      });
    });
  }

  async cancelSubscription(userId: string) {
    const active = await this.prisma.client.subscription.findFirst({
      where: { userId, status: 'ACTIVE', tier: { not: 'FREE' } },
      orderBy: { createdAt: 'desc' },
    });
    if (!active) {
      throw new NotFoundException('No active premium subscription found');
    }

    return this.prisma.client.subscription.update({
      where: { id: active.id },
      data: { cancelAtPeriodEnd: true },
    });
  }

  async resumeSubscription(userId: string) {
    const active = await this.prisma.client.subscription.findFirst({
      where: { userId, status: 'ACTIVE', cancelAtPeriodEnd: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!active) {
      throw new NotFoundException('No canceling subscription found');
    }

    return this.prisma.client.subscription.update({
      where: { id: active.id },
      data: { cancelAtPeriodEnd: false },
    });
  }
}
