# Local and future deployment image for the PWA shell.
# Build from the repository root:
#   docker build -f apps/frontend/Dockerfile --target development .
# The image contains no database credentials and no server secrets.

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
RUN pnpm install --frozen-lockfile --filter @cleaning-platform/frontend...

FROM deps AS development
ENV NODE_ENV=development
COPY tsconfig.base.json ./
COPY apps/frontend/tsconfig.json apps/frontend/tsconfig.json
COPY apps/frontend/vite.config.ts apps/frontend/vite.config.ts
COPY apps/frontend/index.html apps/frontend/index.html
COPY apps/frontend/src apps/frontend/src
WORKDIR /app/apps/frontend
RUN chown -R node:node /app
USER node
EXPOSE 5173
CMD ["pnpm", "dev"]

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/frontend/tsconfig.json apps/frontend/tsconfig.json
COPY apps/frontend/vite.config.ts apps/frontend/vite.config.ts
COPY apps/frontend/index.html apps/frontend/index.html
COPY apps/frontend/src apps/frontend/src
RUN pnpm --filter @cleaning-platform/frontend build

FROM build AS production
ENV NODE_ENV=production
WORKDIR /app/apps/frontend
RUN chown -R node:node /app
USER node
EXPOSE 5173
CMD ["pnpm", "exec", "vite", "preview", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]
