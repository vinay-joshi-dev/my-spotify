# Sonora — Music Streaming Platform

**Sonora** is a production-oriented, full-stack music streaming platform built with a Turborepo + pnpm monorepo (`Next.js 16`, `React 19.2`, `NestJS + Fastify`, `Prisma + PostgreSQL + pgvector`, `BullMQ + Redis + FFmpeg`, `Better Auth`, `Stripe & Razorpay`).

## Monorepo Layout

- `apps/web` — Next.js 16 App Router frontend, persistent dual-deck HLS audio engine, Tailwind CSS 4 UI
- `apps/api` — NestJS + Fastify REST & WebSocket backend across 19 modular domains
- `apps/worker` — BullMQ worker for FFmpeg audio transcoding, loudness analysis, and HLS packaging
- `packages/database` — Prisma ORM schema, PostgreSQL migrations (FTS + `pg_trgm` + `pgvector`), and realistic seed generator
- `packages/validation` — Shared Zod schemas for forms and API DTOs
- `packages/shared` — Shared domain types, API envelope contracts, and utility functions
- `packages/config` — Shared TypeScript, ESLint, and environment configuration
- `packages/ui` — Reusable Radix UI / shadcn-style UI components

## Documentation

- [System Architecture](ARCHITECTURE.md)
- [Database Design](DATABASE.md)
- [API Contracts](API.md)
- [Environment Setup](ENVIRONMENT.md)
- [Development Progress](DEVELOPMENT_PROGRESS.md)

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` and set `DATABASE_URL` and secrets.
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Generate Prisma client, run migrations, and seed the database (including original synthesized audio tracks):
   ```bash
   pnpm db:generate
   pnpm db:migrate
   pnpm db:seed
   ```
4. Start development servers:
   ```bash
   pnpm dev
   ```
5. Or run the entire stack with Docker:
   ```bash
   docker compose up --build
   ```

## Testing

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```
