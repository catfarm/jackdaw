# Stage 1: Install dependencies (including native better-sqlite3 build tools) and build Vite client
FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* tsconfig.json vite.config.ts index.html ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY src ./src
COPY shared ./shared
COPY server ./server
COPY scripts ./scripts
COPY server.ts ./server.ts

RUN npm run build

# Stage 2: Production runtime
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    JACKDAW_DATA_DIR=/app/data \
    JACKDAW_WATCH_DIR=/app/data/watch

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/shared ./shared

RUN mkdir -p /app/data/library /app/data/covers /app/data/watch /app/data/tmp

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthcheck').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
