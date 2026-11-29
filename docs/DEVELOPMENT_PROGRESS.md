# Development progress

## Stage 1 — Local PostgreSQL development environment

Status: implemented and verified locally on 29 November 2026. Not committed. Not pushed.

Stage 2 has not been started.

### Completed work

- Read the Version 10 entity data model and data dictionary (50 pages).
- Inspected the private Origin repository `abey-bruck/clean-site-ops`. Its default branch contains only `DATA_MODEL_ARCHITECTURE_REVIEW.md` (review dated 10 November 2026). It does not contain a Stage 1 monorepo, so this workspace was built here instead of cloned.
- Created the pnpm workspace, strict TypeScript base configuration, and PostgreSQL 17 Docker environment.
- Built the image, started the container, and verified health, connectivity, and persistence.
- Left the operational database with no application tables.

### Pinned versions

| Component | Pinned version | Verified on this machine |
| --- | --- | --- |
| PostgreSQL | Official image `postgres:17.12` (`sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9`) | Server reports `17.12 (Debian 17.12-1.pgdg13+1)` |
| Docker Engine | Docker Desktop 29.8.2, Linux containers | Used for the build and run |
| Docker Compose | v5.6.0 | `docker compose config --quiet` succeeded |
| Node.js | 26.13.1 LTS | Installed with nvm and set as the active default. The previous default was 20.20.2 (end of life). |
| pnpm | 12.23.0 | `pnpm install` completed |
| TypeScript | 7.0.2 | Installed as a root dev dependency. No TypeScript sources exist yet, so the base config is not compiled by itself. |

Azure Database for PostgreSQL Flexible Server is the production target. The local server stays on PostgreSQL 17. Azure manages its own minor version. Local settings checked after initialization: UTF-8 encoding, data checksums on, password encryption `scram-sha-256`.

### Files created

- `.dockerignore`
- `.env.example`
- `.gitattributes`
- `.gitignore`
- `.env` (local only, ignored by Git)
- `README.md`
- `apps/README.md`
- `docker-compose.yml`
- `docs/DEVELOPMENT_PROGRESS.md`
- `infrastructure/postgres/Dockerfile`
- `infrastructure/postgres/.dockerignore`
- `infrastructure/postgres/init/README.md`
- `infrastructure/postgres/scripts/check-host-connection.sh`
- `infrastructure/postgres/scripts/db-check.ps1`
- `package.json`
- `packages/README.md`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `tsconfig.base.json`

Not created, because they would be empty placeholders before their stage:

- `packages/database` Prisma schema, client, and migrations
- `docs/DATABASE_IMPLEMENTATION.md`
- `docs/DATABASE_SECURITY.md`
- Application packages under `apps/frontend`, `apps/backend`, and `apps/worker`
- The Version 10 `.docx`. It was not in the workspace. The review used the supplied Version 10 PDF.

### Architectural decisions

- One Compose service, `postgres`, on a private bridge network named `cleaning_platform_net`.
- Named volume `cleaning_platform_postgres_data`. `pnpm db:down` does not delete it.
- Database name `cleaning_platform`.
- Container port 5432. Host port comes from `POSTGRES_HOST_PORT` and is bound to `127.0.0.1` only.
- This machine already has a PostgreSQL process listening on 5432, so the local `.env` uses host port 5433.
- No password is written into the Dockerfile, Compose file, or any Git-tracked file.
- The Dockerfile installs no extra packages. The official image already provides the server, `psql`, `pg_isready`, and first-boot init scripts.
- New data directories are initialized with data checksums, UTF-8, and locale `C.UTF-8`. Those arguments apply only when the volume is empty.
- `POSTGRES_USER` is the Docker bootstrap superuser. The official image requires that login to create the cluster. It is not a business role and it is not the future API or worker login. Azure will not give the application an unrestricted superuser.
- No init SQL was added. Scripts in `infrastructure/postgres/init` run only on an empty data directory, so they are not the mechanism for later role provisioning.
- Host processes connect through `localhost` and `POSTGRES_HOST_PORT`. Containers on the Compose network connect through the hostname `postgres` and port 5432.
- Azurite, the Service Bus emulator, and its SQL Server dependency are described in Version 10 section 27 for a later full local stack. They are not part of Stage 1.

### Commands executed

From the repository root in PowerShell:

```powershell
nvm install 26.13.1
nvm use 26.13.1
npm install -g pnpm@12.23.0 --allow-scripts=pnpm
nvm reshim
pnpm install
docker compose config --quiet
pnpm db:up
pnpm db:check
```

Persistence was then checked with a temporary table, a container restart, a read, and a drop. That table is not part of the schema.

### Actual test results

| Check | Result |
| --- | --- |
| Compose configuration | Valid (`docker compose config --quiet`, exit 0) |
| Image build | Succeeded. Image `cleaning-platform-postgres:17.12` |
| Container start | `cleaning-platform-postgres` started |
| Health check | `healthy` before and after restart |
| Published port | `127.0.0.1:5433 -> 5432/tcp` |
| Database exists | In-container and host connections both returned database `cleaning_platform` |
| Connections accepted | `pg_isready` reported accepting connections. Host connection through `host.docker.internal` and port 5433 succeeded as `cleaning_platform_admin` |
| Server settings | Version 17.12, data checksums on, encoding UTF8, `password_encryption` `scram-sha-256` |
| Persistence | Inserted `stage1-restart-check`, restarted the container, read the same value back, then dropped the probe table |
| Application tables | `0` ordinary tables in schema `public` after the probe was removed |
| Credentials in Git | `.env` matches `.gitignore`. A content scan found the password only in `.env`. `git status` does not list `.env` |
| pnpm install | Succeeded with TypeScript 7.0.2 |

`pnpm db:check` exit code was 0.

### Errors and unresolved issues

No Stage 1 verification failed.

These items are recorded for later stages. Version 10 overrides earlier sections where it says so. Items still open are marked unresolved.

Resolved by a later Version 10 section, not by a new design choice:

- Tenant context names in the build brief (`app.current_business_id`) differ from section 27.4 (`app.business_id`, `app.user_id`, `app.role`). Stage 5 will use the section 27.4 names.
- Sections 12 and 13 still list QR replacement statuses `IN_PROGRESS`, `PENDING_CONFIRMATION`, and `COMPLETED`. Sections 6.2 and 26 limit the statuses to `PENDING`, `CONFIRMED`, and `CANCELLED`, and use `confirmedByUserId` / `confirmedAt`.
- Section 3.3 shows role profiles as one-to-one with `User`. Section 27.6 requires profile rows to use composite key `(businessId, userId)` so one account can belong to more than one business.
- Section 13 says only a Business Owner creates Supervisor and Receptionist accounts, then says a Receptionist may invite Supervisors and Cleaners. Sections 3.4 and 16.1 agree that a Receptionist may invite Supervisor and Cleaner, a Supervisor may invite Cleaner, and a Business Owner cannot invite another Business Owner.
- Section 13 still describes a supervisor on `SiteAssignment`. Section 26 removes `supervisorUserId`. The supervisor is `Site.supervisorId`.
- Section 12 gives Notification the statuses `QUEUED`, `SENT`, and `FAILED`. Section 18 is the canonical notification schema: read state is `Notification.readAt`, and delivery status lives on `NotificationDelivery`.
- Section 12 mentions `User.invitedAt`. Section 16 stores invitations in `Invitation`, not on `User`.

Unresolved before schema design:

- Section 27.6 says the rules for several physical site QR copies that share one QR identity still need confirmation. `tokenHash` is described as unique per identity, while multiple `QRLabel` rows may represent physical copies.
- Section 27.6 says Subscription billing, Stripe webhook mapping, plan pricing, and the status state machine are not finalized. `Subscription.status` is an open `VARCHAR(40)`.
- `BusinessOwnerProfile.businessAccessLevel` is only an example (`FULL_ADMIN`). It is not a closed list. The 10 November review recommended removing it so it does not become a second permission axis. Version 10 did not remove it.
- Some address and contact columns omit a length in the dictionary tables. Lengths will be taken from the explicit sibling fields unless you specify otherwise. Examples: Business `suburb`, `state`, `postcode`, and `country`.

The 10 November architecture review recommended additional entities such as `AccountToken`, `AttendanceCorrection`, `WorkflowStatusEvent`, `SupplyRequestAmendment`, `QRLabelSlot`, `SiteSupervisorAssignment`, and `BusinessSettings`. Version 10 did not adopt those tables. They will not be added unless you approve them.

`cleaning_platform_admin` is currently a superuser with `CREATEDB`, `CREATEROLE`, and `BYPASSRLS`. That is expected for the official image's bootstrap login. Stage 2 has to add separate non-superuser runtime roles before any application connection is allowed to use the database.

### Security considerations

- The host port is bound to loopback only.
- The database password exists only in the untracked `.env`.
- `.env.example` contains the placeholder `replace-with-a-long-random-password`.
- No application role, Row-Level Security policy, or API exists yet. The bootstrap login must not be copied into application configuration.
- `pnpm db:down` keeps the volume. Removing it requires an explicit `docker compose down -v`, which was not run.

### Manual verification

From the repository root:

```powershell
pnpm db:ps
pnpm db:check
docker compose exec postgres psql -U cleaning_platform_admin -d cleaning_platform -c "SELECT current_database();"
```

The container should be healthy, and both checks should report database `cleaning_platform`.

### Proposed next stage

Stage 2: PostgreSQL roles and least-privilege grants from Version 10 section 27.4, including repeatable provisioning scripts that do not depend on a first-boot init directory.

Waiting for approval before creating roles, Prisma models, migrations, or Row-Level Security policies.
