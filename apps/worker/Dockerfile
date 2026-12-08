# Local and future deployment image for the worker shell.
# Build from the repository root:
#   docker build -f apps/worker/Dockerfile --target development .
# Credentials are supplied at runtime. They are not copied into image layers.
# The worker listens only on the Docker network. Compose does not publish its port.

FROM node:26.13.1-bookworm-slim AS base
RUN npm install -g pnpm@12.23.0
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/frontend/package.json apps/frontend/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/billing/package.json packages/billing/package.json
RUN pnpm install --frozen-lockfile --filter @cleaning-platform/worker... --filter @cleaning-platform/backend... --filter @cleaning-platform/billing... --filter @cleaning-platform/database...

FROM deps AS development
ENV NODE_ENV=development
COPY tsconfig.base.json ./
COPY packages/database/prisma.config.ts packages/database/prisma.config.ts
COPY packages/database/prisma packages/database/prisma
COPY packages/database/src packages/database/src
COPY packages/database/tsconfig.json packages/database/tsconfig.json
RUN DIRECT_DATABASE_URL=postgresql://app_migrator:unused@127.0.0.1:5432/cleaning_platform pnpm --filter @cleaning-platform/database build
COPY packages/billing/tsconfig.json packages/billing/tsconfig.json
COPY packages/billing/src packages/billing/src
RUN pnpm --filter @cleaning-platform/billing build
COPY apps/backend/package.json apps/backend/package.json
COPY apps/backend/tsconfig.json apps/backend/tsconfig.json
COPY apps/backend/src apps/backend/src
RUN pnpm --filter @cleaning-platform/backend build
COPY apps/worker/tsconfig.json apps/worker/tsconfig.json
COPY apps/worker/src apps/worker/src
COPY apps/worker/scripts apps/worker/scripts
WORKDIR /app/apps/worker
RUN chown -R node:node /app
USER node
EXPOSE 3002
CMD ["pnpm", "dev"]

FROM deps AS build
ENV NODE_ENV=production
COPY tsconfig.base.json ./
COPY packages/database/prisma.config.ts packages/database/prisma.config.ts
COPY packages/database/prisma packages/database/prisma
COPY packages/database/src packages/database/src
COPY packages/database/tsconfig.json packages/database/tsconfig.json
RUN DIRECT_DATABASE_URL=postgresql://app_migrator:unused@127.0.0.1:5432/cleaning_platform pnpm --filter @cleaning-platform/database build
COPY packages/billing/tsconfig.json packages/billing/tsconfig.json
COPY packages/billing/src packages/billing/src
RUN pnpm --filter @cleaning-platform/billing build
COPY apps/backend/package.json apps/backend/package.json
COPY apps/backend/tsconfig.json apps/backend/tsconfig.json
COPY apps/backend/src apps/backend/src
RUN pnpm --filter @cleaning-platform/backend build
COPY apps/worker/tsconfig.json apps/worker/tsconfig.json
COPY apps/worker/src apps/worker/src
RUN pnpm --filter @cleaning-platform/worker build

FROM build AS production
ENV NODE_ENV=production
WORKDIR /app/apps/worker
RUN chown -R node:node /app
USER node
EXPOSE 3002
CMD ["node", "dist/index.js"]
