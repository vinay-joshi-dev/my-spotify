FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/validation/package.json ./packages/validation/
COPY packages/ui/package.json ./packages/ui/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --filter @sonora/web...

COPY packages ./packages
COPY apps/web ./apps/web

RUN pnpm --filter @sonora/web... build

EXPOSE 3000
CMD ["pnpm", "--filter", "@sonora/web", "start"]
