FROM node:22-alpine AS base
RUN apk add --no-cache ffmpeg
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/config/package.json ./packages/config/
COPY packages/shared/package.json ./packages/shared/
COPY packages/database/package.json ./packages/database/
COPY apps/worker/package.json ./apps/worker/

RUN pnpm install --filter @sonora/worker...

COPY packages ./packages
COPY apps/worker ./apps/worker

RUN pnpm --filter @sonora/database db:generate
RUN pnpm --filter @sonora/worker... build

CMD ["node", "apps/worker/dist/index.js"]
