import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import crypto from 'node:crypto';
import Stripe from 'stripe';
import Razorpay from 'razorpay';
import { PrismaService } from '../../common/prisma.service.js';
import { SubscriptionService } from '../subscription/subscription.service.js';
import { AuthGuard, CurrentUser, type AuthenticatedUser } from '../auth/auth.guard.js';
import { ZodValidationPipe } from '../../common/zod.pipe.js';
import { checkoutSchema } from '@sonora/validation';
import { SUBSCRIPTION_PLANS } from '@sonora/config';
import { z } from 'zod';

type CheckoutDto = z.infer<typeof checkoutSchema>;

@Controller('api/v1/payments')
export class PaymentsController {
  private readonly stripe: Stripe | null;
  private readonly razorpay: Razorpay | null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SubscriptionService) private readonly subscriptionService: SubscriptionService
  ) {
    this.stripe = process.env.STRIPE_SECRET_KEY
      ? new Stripe(process.env.STRIPE_SECRET_KEY)
      : null;

    this.razorpay =
      process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
        ? new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET,
          })
        : null;
  }

  @Get('history')
  @UseGuards(AuthGuard)
  async getPaymentHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.client.payment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Post('checkout')
  @UseGuards(AuthGuard)
  async createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(checkoutSchema)) body: CheckoutDto
  ) {
    const plan = SUBSCRIPTION_PLANS[body.planId];
    const amount = body.currency === 'INR' ? plan.priceInrPaise : plan.priceUsdCents;
    const appUrl = process.env.APP_URL || 'http://localhost:3000';

    if (body.provider === 'STRIPE') {
      if (!this.stripe) {
        throw new BadRequestException(
          'Stripe is not configured in environment (set STRIPE_SECRET_KEY to enable live checkout)'
        );
      }

      const session = await this.stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [
          {
            price_data: {
              currency: body.currency.toLowerCase(),
              product_data: { name: plan.name },
              unit_amount: amount,
            },
            quantity: 1,
          },
        ],
        metadata: { userId: user.id, planId: body.planId },
        success_url: `${appUrl}/settings?billing=success`,
        cancel_url: `${appUrl}/settings?billing=canceled`,
      });

      await this.prisma.client.payment.create({
        data: {
          userId: user.id,
          provider: 'STRIPE',
          providerPaymentId: session.id,
          amount,
          currency: body.currency,
          status: 'PENDING',
          planId: body.planId,
        },
      });

      return { provider: 'STRIPE', checkoutUrl: session.url, sessionId: session.id };
    }

    if (!this.razorpay) {
      throw new BadRequestException(
        'Razorpay is not configured in environment (set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)'
      );
    }

    const order = await this.razorpay.orders.create({
      amount,
      currency: 'INR',
      receipt: `sonora_${user.id.slice(0, 8)}_${Date.now()}`,
      notes: { userId: user.id, planId: body.planId },
    });

    await this.prisma.client.payment.create({
      data: {
        userId: user.id,
        provider: 'RAZORPAY',
        providerPaymentId: order.id,
        amount,
        currency: 'INR',
        status: 'PENDING',
        planId: body.planId,
      },
    });

    return {
      provider: 'RAZORPAY',
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    };
  }

  @Post('webhooks/stripe')
  async stripeWebhook(
    @Req() req: FastifyRequest & { rawBody?: Buffer },
    @Headers('stripe-signature') signature?: string
  ) {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!this.stripe || !webhookSecret || !signature) {
      throw new BadRequestException('Stripe webhook verification not configured');
    }

    const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const event = this.stripe.webhooks.constructEvent(raw, signature, webhookSecret);

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId;
      const planId = session.metadata?.planId as 'PREMIUM_MONTHLY' | 'PREMIUM_YEARLY' | undefined;
      if (userId && planId) {
        const sub = await this.subscriptionService.activateSubscription(
          userId,
          planId,
          'STRIPE',
          session.id
        );
        await this.prisma.client.payment.updateMany({
          where: { providerPaymentId: session.id },
          data: { status: 'SUCCEEDED', subscriptionId: sub.id },
        });
      }
    }

    return { received: true };
  }

  @Post('webhooks/razorpay')
  async razorpayWebhook(
    @Req() req: FastifyRequest,
    @Headers('x-razorpay-signature') signature?: string
  ) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature) {
      throw new BadRequestException('Razorpay webhook verification not configured');
    }

    const bodyString = JSON.stringify(req.body ?? {});
    const expected = crypto.createHmac('sha256', secret).update(bodyString).digest('hex');
    if (
      expected.length !== signature.length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
    ) {
      throw new BadRequestException('Invalid Razorpay webhook signature');
    }

    const payload = req.body as {
      event?: string;
      payload?: { payment?: { entity?: { order_id?: string; notes?: Record<string, string> } } };
    };

    if (payload.event === 'payment.captured') {
      const entity = payload.payload?.payment?.entity;
      const orderId = entity?.order_id;
      const userId = entity?.notes?.userId;
      const planId = entity?.notes?.planId as 'PREMIUM_MONTHLY' | 'PREMIUM_YEARLY' | undefined;
      if (orderId && userId && planId) {
        const sub = await this.subscriptionService.activateSubscription(
          userId,
          planId,
          'RAZORPAY',
          orderId
        );
        await this.prisma.client.payment.updateMany({
          where: { providerPaymentId: orderId },
          data: { status: 'SUCCEEDED', subscriptionId: sub.id },
        });
      }
    }

    return { received: true };
  }
}
