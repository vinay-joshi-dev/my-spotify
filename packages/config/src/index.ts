import { z } from 'zod';

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  BETTER_AUTH_SECRET: z.string().min(16),
  BETTER_AUTH_URL: z.string().url().default('http://localhost:4000'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  STREAM_SIGNING_SECRET: z.string().min(16),
  STREAM_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('sonora-media'),
  S3_ACCESS_KEY_ID: z.string().default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().default('minioadmin'),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  CDN_BASE_URL: z.string().optional().default(''),
  STRIPE_SECRET_KEY: z.string().optional().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(''),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  SENTRY_DSN: z.string().optional().default(''),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional().default(''),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(raw: Record<string, string | undefined> = process.env): ServerEnv {
  return serverEnvSchema.parse(raw);
}

export const AUDIO_QUALITY_BITRATES = {
  STANDARD: 128,
  HIGH: 256,
  LOSSLESS: 320,
} as const;

export const SUBSCRIPTION_PLANS = {
  FREE: {
    id: 'FREE',
    name: 'Sonora Free',
    priceUsdCents: 0,
    priceInrPaise: 0,
    maxAudioQuality: 'STANDARD' as const,
    offlineDownloads: false,
    adFree: false,
    collaborativeSessions: true,
    maxQueueItems: 50,
  },
  PREMIUM_MONTHLY: {
    id: 'PREMIUM_MONTHLY',
    name: 'Sonora Premium Monthly',
    priceUsdCents: 999,
    priceInrPaise: 14900,
    maxAudioQuality: 'LOSSLESS' as const,
    offlineDownloads: true,
    adFree: true,
    collaborativeSessions: true,
    maxQueueItems: 500,
  },
  PREMIUM_YEARLY: {
    id: 'PREMIUM_YEARLY',
    name: 'Sonora Premium Yearly',
    priceUsdCents: 9900,
    priceInrPaise: 149900,
    maxAudioQuality: 'LOSSLESS' as const,
    offlineDownloads: true,
    adFree: true,
    collaborativeSessions: true,
    maxQueueItems: 500,
  },
} as const;
