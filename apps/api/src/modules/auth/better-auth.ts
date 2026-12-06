import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { prisma } from '@sonora/database';
import crypto from 'node:crypto';

export function createBetterAuth() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  return betterAuth({
    database: prismaAdapter(prisma, {
      provider: 'postgresql',
    }),
    secret: process.env.BETTER_AUTH_SECRET || 'sonora-dev-secret-change-in-production-32chars-min',
    baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:4000',
    trustedOrigins: [
      process.env.APP_URL || 'http://localhost:3000',
      process.env.API_URL || 'http://localhost:4000',
    ],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    user: {
      additionalFields: {
        role: {
          type: 'string',
          defaultValue: 'USER',
          input: false,
        },
        username: {
          type: 'string',
          required: false,
        },
      },
    },
    advanced: {
      database: {
        generateId: () => crypto.randomUUID(),
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  });
}

export type SonoraAuth = ReturnType<typeof createBetterAuth>;

let singletonAuth: SonoraAuth | null = null;
export function getAuth(): SonoraAuth {
  if (!singletonAuth) {
    singletonAuth = createBetterAuth();
  }
  return singletonAuth;
}
