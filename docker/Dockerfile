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
# What the running app doesn't need: development-only packages (ESLint,
# Tailwind, ...) and the build's own cache. The Prisma CLI stays: it's a
# regular dependency, for migrations at startup.
# Pruning keeps TypeScript and Playwright (optional peers of Prisma's client
# and Next), and npm installs both the glibc and the musl builds of Next's
# compiler and the image libraries; this is Alpine (musl), so the glibc ones
# can never load. Those go too.
RUN npm prune --omit=dev --no-audit --no-fund \
  && rm -rf .next/cache \
    node_modules/typescript node_modules/playwright node_modules/playwright-core node_modules/@playwright \
    node_modules/@next/*-gnu node_modules/@img/sharp-linux-* node_modules/@img/sharp-libvips-linux-*

# ---- runner: production image ----
# Copies the (pruned) node_modules tree rather than Next's standalone trace,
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

# Owned by the app's user as they're copied in. (A `chown -R` afterwards
# would store every file a second time, in a layer of its own.)
COPY --chown=nextjs:nodejs --from=builder /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs --from=builder /app/.next ./.next
COPY --chown=nextjs:nodejs --from=builder /app/public ./public
COPY --chown=nextjs:nodejs --from=builder /app/package.json ./package.json
COPY --chown=nextjs:nodejs --from=builder /app/prisma ./prisma
COPY --chown=nextjs:nodejs --from=builder /app/prisma.config.ts ./prisma.config.ts
# Read at startup for settings like hiding the X-Powered-By header (the
# security headers themselves are baked into the build). Node strips its
# types itself, so it needs neither TypeScript nor Next's compiler.
COPY --chown=nextjs:nodejs --from=builder /app/next.config.ts ./next.config.ts
COPY --chown=nextjs:nodejs docker/entrypoint.sh ./entrypoint.sh
# Strip any CRLF line endings a Windows checkout may have introduced —
# a CR before the shebang's newline makes the kernel look for a literal
# "/bin/sh\r" interpreter, which fails with "no such file or directory".
RUN sed -i 's/\r$//' ./entrypoint.sh \
  && chmod +x ./entrypoint.sh \
  && chown nextjs:nodejs /app \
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
