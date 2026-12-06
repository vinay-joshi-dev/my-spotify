FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/config/package.json ./packages/config/
COPY packages/shared/package.json ./packages/shared/
COPY packages/validation/package.json ./packages/validation/
COPY packages/database/package.json ./packages/database/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --filter @sonora/api...

COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @sonora/database db:generate
RUN pnpm --filter @sonora/api... build

EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
