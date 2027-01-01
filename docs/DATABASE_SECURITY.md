# Database security

Stage 2 provisions PostgreSQL logins and grants. Row-Level Security helpers and the business-policy catalog are described in `docs/DATABASE_RLS.md`. Business tables are still created by a later migration.

Business roles are not database logins. Business Owner, Supervisor, Receptionist, and Cleaner are stored later in `UserRole`. No cleaner, supervisor, receptionist, or owner receives a PostgreSQL password.

## Roles

| PostgreSQL role | Login | Purpose |
| --- | --- | --- |
| `cleaning_platform_admin` | Yes | Docker bootstrap administrator. The official image makes this user a superuser so it can initialize the cluster. It is the local emergency administrator. |
| `app_owner` | No | Owns application tables created by migrations. |
| `app_migrator` | Yes | Runs migrations. Every session becomes `app_owner`, so new objects are not owned by the migration login. |
| `app_api` | Yes | API runtime. Data changes only. No schema changes. |
| `app_worker` | Yes | Worker runtime. Same data privileges as the API. No schema changes. |
| `app_public_report` | Yes | Anonymous public-report login. Can connect. `INSERT` on `PublicReport` only, after that table exists. |
| `app_reporting` | Yes | Read-only reporting. `SELECT` only. |

`app_api` and `app_worker` are the names used by the Version 10 row-level policy example. The policies themselves are in `docs/DATABASE_RLS.md`.

Runtime roles are `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`, `NOINHERIT`, and `NOREPLICATION`. They do not own application tables and cannot create objects in `public`. Provisioning removes any membership those roles have in `app_owner`, `app_migrator`, each other, or PostgreSQL built-in privileged roles such as `pg_read_all_data`. Indirect membership that cannot be revoked stops the script.

The local bootstrap user remains a superuser. Azure Database for PostgreSQL Flexible Server will not provide that privilege to the application. The same provisioning file can be run there by an administrator with `CREATEROLE`. The script grants that administrator membership in `app_owner` so default privileges can be set without superuser. Grants use `current_database()`, so the Azure database does not have to be named `cleaning_platform`. Do not point the API or worker at the bootstrap login. Differences between this Docker cluster and Azure are listed in `docs/DATABASE_RLS.md`.

## Privileges

`PUBLIC` cannot connect to the current database and cannot use or create objects in schema `public`.

Named grants:

- `app_migrator`, `app_api`, `app_worker`, and `app_reporting` can connect and create temporary tables.
- `app_public_report` can connect and cannot create temporary tables.
- `app_owner` can create objects in `public`.
- The other application roles have `USAGE` on `public` only.

Tables, sequences, and functions created by `app_owner` get these default privileges:

- `app_api` and `app_worker`: `SELECT`, `INSERT`, `UPDATE`, `DELETE` on tables, and `USAGE` plus `SELECT` on sequences.
- `app_reporting`: `SELECT` on tables, and `USAGE` plus `SELECT` on sequences.
- `app_public_report`: no default table, sequence, or function privileges.
- `PUBLIC`: no privileges on those new tables, sequences, or functions.

`PublicReport` is a second exception. When that table exists, `app_public_report` receives `INSERT` only. It does not receive `SELECT`, `UPDATE`, or `DELETE` on `PublicReport`, and it receives nothing on the other tables. `provision-roles.sql` applies that grant when `PublicReport` already exists. The migration that creates `PublicReport` must run the provisioning script again, or include the same grant, in that migration. `app_reporting` stays select-only on tables created by `app_owner`.

`EXECUTE` is not granted to `PUBLIC` on functions created by `app_owner`. A migration grants execute only on a reviewed function. `current_business_id()` is granted to `app_api`, `app_worker`, and `app_reporting`. `submit_public_report(...)` is granted to `app_public_report` when that function exists. The policy-management functions stay with `app_owner`.

`TRUNCATE` is not part of the default table grant. Provisioning also revokes it from runtime roles on tables `app_owner` already owns.

`AuditEvent` is append-only for runtime roles. They may insert and select audit rows, and must not update, delete, or truncate them. `packages/database/prisma/rls/protect-audit-event.sql` belongs in the migration that creates the table, before that migration commits. `provision-roles.sql` applies the same restriction whenever the table already exists. `_prisma_migrations` is revoked from every runtime role.

Existing tables, sequences, and `app_owner` functions are revised on every run. Default privileges cover only objects created afterwards. Repeating the script does not disable Row-Level Security.

Passwords use `scram-sha-256`. They live only in the untracked `.env` file. Connections from Windows through the published host port require the password. Inside the container, the official image still trusts local sockets and `127.0.0.1`. Application checks use the Docker network, where the server requires a password.

## Commands

From the repository root:

```powershell
pnpm db:provision-roles
pnpm db:test-roles
pnpm db:test-rls
```

`pnpm db:provision-roles` can be run again after the database already contains data. It does not drop tables, roles, or the data volume.

Connect with `psql` inside the container:

```powershell
docker compose exec postgres psql -U app_api -d cleaning_platform
```

That container-local socket does not ask for a password. From Windows, use the host port and the password in `.env`:

```powershell
psql -h localhost -p 5433 -U app_api -d cleaning_platform
```

Use port value `POSTGRES_HOST_PORT` if it is not 5433. The migration login is `app_migrator`. The bootstrap login is `cleaning_platform_admin` and should not be used by the API, worker, or future Prisma Client.

## Authorization layers

Application roles decide what a person may do inside a business. PostgreSQL roles decide what the API, worker, reporting, migration, and public-report processes may do. Row-Level Security decides which rows those processes can see. The grants in this file do not replace membership checks. The row policies are in `docs/DATABASE_RLS.md`.

Receptionists may access existing site QR codes for authorized operational purposes but must not initiate, confirm, cancel or otherwise perform site QR code replacement operations. The API reads the role from the authenticated membership in the current business. It does not trust a role, user id, or business id supplied by the client. A receptionist replacement request returns HTTP 403 before any QR token, replacement row, or replacement audit event is written.
