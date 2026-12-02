# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY scripts ./scripts
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

FROM base AS run
ENV NODE_ENV=production PORT=3100 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
EXPOSE 3100
CMD ["sh", "scripts/docker-entrypoint.sh"]
