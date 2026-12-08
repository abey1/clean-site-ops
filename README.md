# Cleaning Operations & Site Management Platform

Release 1 uses one operational PostgreSQL database. Stage 1 is the local PostgreSQL environment. Stage 2 is the PostgreSQL login and privilege setup. Stage 3 is the Prisma schema and generated client. The business tables are not in the database yet. Row-Level Security helpers are installed, and the business policies are applied with the migration that creates those tables. API endpoints are a later stage.

## Pinned versions

| Component | Version | Role |
| --- | --- | --- |
| PostgreSQL image | `postgres:17.12` | Local server. Major 17 matches Azure Database for PostgreSQL Flexible Server. Azure applies its own minor updates. |
| Docker Compose | v5.6.0 (this machine) | Local orchestration |
| Node.js | 26.13.1 LTS required | Current LTS as of 29 November 2026. Node 24.22.3 and 22.23.5 are still supported LTS lines. Node 20 is end of life. |
| pnpm | 12.23.0 | Workspace package manager |
| TypeScript | 7.0.2 | Strict base configuration, extended by `@cleaning-platform/database` |
| Prisma ORM | 7.10.1 | Schema and generated client. Prisma 8 is still a release candidate. |
| `@prisma/adapter-pg` | 7.10.1 | Runtime PostgreSQL driver adapter |
| `pg` | 8.23.1 | Node PostgreSQL driver used by the adapter |

Node.js 26.13.1 LTS is the version this workspace expects. It was installed with nvm and set as the active default during Stage 1. The previous nvm default was Node.js 20.20.2, which is end of life. Switch back with `nvm use 20.20.2` only if another project still requires it. pnpm 12.23.0 is installed globally for this Node version.

`tsconfig.base.json` is the strict compiler baseline. `@cleaning-platform/database` extends it. The base file is not compiled by itself.

The local application stack is documented in `docs/LOCAL_DOCKER.md`. `docker compose up -d --build` starts PostgreSQL, the API, the worker, and the PWA. `pnpm db:up` still starts only PostgreSQL.

## Local PostgreSQL

The database name is `cleaning_platform`. The server listens on port 5432 inside the container. The host port is `POSTGRES_HOST_PORT`, published only on `127.0.0.1`.

No password is stored in the Dockerfile, Compose file, or any Git-tracked file. Copy the example environment file and set a real password:

```powershell
Copy-Item .env.example .env
# Edit .env and replace POSTGRES_PASSWORD.
```

If another PostgreSQL is already listening on 5432, set `POSTGRES_HOST_PORT` to a free port such as `5433` before the first start. This machine already has a PostgreSQL process on 5432, so the local `.env` uses host port 5433.

### Commands

Run these from the repository root in PowerShell:

```powershell
pnpm install
pnpm db:up
pnpm db:ps
pnpm db:check
pnpm db:provision-roles
pnpm db:test-roles
pnpm db:test-rls
pnpm db:migrate
pnpm db:validate
pnpm db:generate
pnpm db:logs
pnpm db:down
```

| Script | Action |
| --- | --- |
| `pnpm db:up` | Build the PostgreSQL image and start it in the background |
| `pnpm db:down` | Stop and remove the container. The named volume is kept |
| `pnpm db:logs` | Follow PostgreSQL logs. Press Ctrl+C to stop following |
| `pnpm db:ps` | Show container status |
| `pnpm db:check` | Check `pg_isready`, an in-container query, and a connection through the published host port |
| `pnpm db:provision-roles` | Create or correct database logins and grants. Safe to run again |
| `pnpm db:test-roles` | Re-run role provisioning and test each login in a disposable database |
| `pnpm db:test-rls` | Test business isolation in a disposable database |
| `pnpm db:migrate` | Apply Prisma migrations with `app_migrator` |
| `pnpm db:validate` | Check the Prisma schema. This does not create tables |
| `pnpm db:generate` | Generate the Prisma Client into `packages/database/src/generated` |

`pnpm db:down` does not delete data. Do not run `docker compose down -v` unless you intend to destroy the local data directory.

### Connection strings

Applications running on Windows use the host port:

```text
postgresql://cleaning_platform_admin:<password>@localhost:<POSTGRES_HOST_PORT>/cleaning_platform
```

Applications running in the same Docker Compose network use the service name and the container port:

```text
postgresql://cleaning_platform_admin:<password>@postgres:5432/cleaning_platform
```

The host string is for tools and processes on Windows. The service-name string works only from another container on `cleaning_platform_net`. Port 5432 in that second string is the container port, not `POSTGRES_HOST_PORT`.

Prisma CLI reads `DIRECT_DATABASE_URL` from `.env`. That URL uses `app_migrator` and the Windows host port. The API will set `DATABASE_URL` to `app_api`. The worker will set `DATABASE_URL` to `app_worker`. Neither runtime URL is stored as the bootstrap administrator.

## What this image changes

The Dockerfile uses the official `postgres:17.12` image and installs nothing else. `pg_isready` and the first-boot entrypoint are already in that image.

Compose sets `POSTGRES_INITDB_ARGS` so a new data directory is created with data checksums, UTF-8, and the `C.UTF-8` locale. Those arguments apply only while the data volume is empty.

The official image creates `POSTGRES_USER` as a bootstrap superuser. That login exists so Docker can initialize the cluster. It is not a business role and it is not the runtime role the API or worker will use. `pnpm db:provision-roles` adds `app_owner`, `app_migrator`, `app_api`, `app_worker`, `app_public_report`, and `app_reporting`. See `docs/DATABASE_SECURITY.md`. Azure Flexible Server will not provide an unrestricted superuser to the application.

## Layout

```text
apps/                  reserved for later frontend, backend, and worker
packages/database      Prisma schema and generated client
infrastructure/postgres
docs/DATABASE_IMPLEMENTATION.md
docs/DATABASE_SECURITY.md
docs/DEVELOPMENT_PROGRESS.md
docker-compose.yml
```

The schema in `packages/database/prisma/schema.prisma` is the Release 1 model. `pnpm db:validate` and `pnpm db:generate` do not create those tables. See `docs/DATABASE_IMPLEMENTATION.md`.
