# syntax=docker/dockerfile:1.10
# One Dockerfile, two images ("targets"):
#   web     the Next.js server (standalone output)   docker build --target web .
#   worker  the checker/alert worker + migrate script docker build --target worker .
# A multi-stage build: the heavy build tools live in the early stages, and
# the final images copy only what they need to RUN.

ARG NODE_VERSION=24

# ---- 1. deps: install ALL packages (build tools included) -----------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
# Copy only the package files first: Docker caches this layer, so
# `npm ci` re-runs only when dependencies change, not on every code edit.
COPY package.json package-lock.json ./
RUN npm ci

# ---- 2. build: compile the app and bundle the worker ---------------------
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholders so modules that read env vars at import time can load during
# the build. NOT real secrets: the real values are given when containers start.
ENV DATABASE_URL=postgres://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-not-a-real-secret
# Every web replica must share ONE Server Actions key, or an action rendered
# by replica 1 fails on replica 2. Passed as a build SECRET: available to
# this RUN only, never stored in the image or its history.
RUN --mount=type=secret,id=actions_key,env=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY \
    npm run build && npm run build:worker

# ---- 3a. web: just the standalone server --------------------------------
FROM node:${NODE_VERSION}-alpine AS web
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# standalone = server.js + only the node_modules files it actually uses.
COPY --from=build --chown=node:node /app/.next/standalone ./
# Static files (JS/CSS chunks, fonts) and /public aren't included by default.
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Never run as root: if the app is ever exploited, the attacker isn't root.
USER node
EXPOSE 3000
# `node` directly (not `npm start`) so Docker's stop signal (SIGTERM)
# reaches Node itself and the server can finish in-flight requests.
CMD ["node", "server.js"]

# ---- 3b. worker: two bundled files + the SQL migrations -------------------
FROM node:${NODE_VERSION}-alpine AS worker
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/drizzle ./drizzle
USER node
CMD ["node", "dist/worker.js"]
