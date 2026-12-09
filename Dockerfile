# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 dockmore

COPY --from=builder --chown=dockmore:nodejs /app/package.json ./package.json
COPY --from=builder --chown=dockmore:nodejs /app/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=builder --chown=dockmore:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=dockmore:nodejs /app/.next ./.next
COPY --from=builder --chown=dockmore:nodejs /app/public ./public
COPY --from=builder --chown=dockmore:nodejs /app/config ./config
COPY --from=builder --chown=dockmore:nodejs /app/lib ./lib
COPY --from=builder --chown=dockmore:nodejs /app/models ./models
COPY --from=builder --chown=dockmore:nodejs /app/modules ./modules
COPY --from=builder --chown=dockmore:nodejs /app/providers ./providers
COPY --from=builder --chown=dockmore:nodejs /app/workers ./workers
COPY --from=builder --chown=dockmore:nodejs /app/tsconfig.json ./tsconfig.json

USER dockmore
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://localhost:3000/api/v1/health || exit 1
CMD ["pnpm", "start"]
