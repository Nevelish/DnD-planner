# syntax=docker/dockerfile:1

# Alpine 3.23, not the newest: it's the last that packages the PostgreSQL 16
# client tools, which the app's backups need to match the postgres:16 database
# (a newer pg_dump's backups don't restore into 16). Move up together with
# the database. The PR build in CI checks the image still builds.
FROM node:22-alpine3.23 AS base

# ---- deps: install full dependency tree (needed for prisma generate + build) ----
FROM base AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- builder: generate prisma client and build the Next.js app ----
FROM base AS builder
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

# ---- runner: production image ----
# Copies the full node_modules tree (rather than Next's standalone trace)
# so the Prisma CLI's own dependency graph — never imported by the app
# itself, so Next's tracer doesn't pick it up — is always complete, with
# every package's .bin symlinks intact for relative-asset resolution.
FROM base AS runner
# tzdata: Alpine ships without timezone files, so a TZ env var (e.g.
# Europe/Oslo, used for scheduled reminder text) would otherwise be ignored
# by everything but Node's own bundled zone data.
# postgresql16-client: pg_dump for the nightly backups (Admin -> Backups),
# and pg_restore/psql for restoring one.
RUN apk add --no-cache openssl tzdata postgresql16-client
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY docker/entrypoint.sh ./entrypoint.sh
# Strip any CRLF line endings a Windows checkout may have introduced —
# a CR before the shebang's newline makes the kernel look for a literal
# "/bin/sh\r" interpreter, which fails with "no such file or directory".
RUN sed -i 's/\r$//' ./entrypoint.sh \
  && chmod +x ./entrypoint.sh \
  && chown -R nextjs:nodejs /app \
  && mkdir -p /backups && chown nextjs:nodejs /backups

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Lets Docker (and TrueNAS's Apps page) tell a running app from a hung one.
# The start period covers applying migrations before the server listens.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1

ENTRYPOINT ["./entrypoint.sh"]
