import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import 'reflect-metadata';

const rootEnvPath = path.resolve(import.meta.dirname, '../../..', '.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
dotenv.config();
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';
import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppModule } from './app.module.js';
import { GlobalHttpExceptionFilter } from './common/http-exception.filter.js';
import { ResponseEnvelopeInterceptor } from './common/response.interceptor.js';
import { initObservability } from './common/telemetry.js';
import { getAuth } from './modules/auth/better-auth.js';

export async function createApp(): Promise<NestFastifyApplication> {
  initObservability();

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: process.env.NODE_ENV !== 'test' }),
    { rawBody: true }
  );

  const fastify = app.getHttpAdapter().getInstance();

  await fastify.register(fastifyCookie);
  await fastify.register(fastifyHelmet, {
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  });
  await fastify.register(fastifyCors, {
    origin: [
      process.env.APP_URL || 'http://localhost:3000',
      'http://127.0.0.1:3000',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await fastify.register(fastifyMultipart, {
    limits: { fileSize: 100 * 1024 * 1024 },
  });
  await fastify.register(fastifyRateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // Mount Better Auth handler on /api/auth/*
  const auth = getAuth();
  fastify.all('/api/auth/*', async (request: FastifyRequest, reply: FastifyReply) => {
    const origin = process.env.BETTER_AUTH_URL || `http://${request.headers.host || 'localhost:4000'}`;
    const url = new URL(request.url, origin);
    const headers = new Headers();
    for (const [k, v] of Object.entries(request.headers)) {
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else if (typeof v === 'string') {
        headers.set(k, v);
      }
    }

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== undefined;
    const body = hasBody
      ? typeof request.body === 'string'
        ? request.body
        : JSON.stringify(request.body)
      : undefined;

    const webReq = new Request(url.toString(), {
      method: request.method,
      headers,
      body,
    });

    const res = await auth.handler(webReq);
    reply.status(res.status);
    res.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'set-cookie') {
        reply.header(key, value);
      }
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const cookie of setCookies) {
      reply.header('set-cookie', cookie);
    }

    const text = await res.text();
    return reply.send(text);
  });

  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

  return app;
}

async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`Sonora API listening on http://localhost:${port}`);
}

const isEntrypoint =
  process.argv[1]?.endsWith('main.ts') || process.argv[1]?.endsWith('main.js');
if (isEntrypoint) {
  void bootstrap();
}
