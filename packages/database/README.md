# @cleaning-platform/database

Prisma schema and generated client for the operational PostgreSQL database.

The business tables are defined here and are not created until their migration. Row-Level Security helpers are in `prisma/migrations/20261130100000_rls_infrastructure`. The policy catalog is `prisma/rls/business-policies.sql`.

## Commands

From the repository root:

```powershell
pnpm db:validate
pnpm db:generate
```

`pnpm db:generate` writes the client to `src/generated`. Do not edit those files.

## Connections

`prisma.config.ts` reads `DIRECT_DATABASE_URL` for Prisma CLI commands. That URL must use `app_migrator`.

`getPrismaClient(role)` keeps one pool per runtime login: `app_api`, `app_worker`, `app_public_report`, and `app_reporting`. A call for one role never returns the client created for another. `getPrismaClient()` with no argument uses the process role, from `DB_USER` or from the user in `DATABASE_URL`. Those two must name the same role when both are set. `DATABASE_POOL_MAX` defaults to 5 for each pool.

The API process opens `app_api` and `app_public_report`. The worker process opens only `app_worker`. A reporting process opens only `app_reporting` by setting `DB_USER=app_reporting`. It does not run inside the API or the worker. Passwords are separate: `DB_PASSWORD` belongs to `DB_USER`, and `PUBLIC_REPORT_DB_PASSWORD`, `WORKER_DB_PASSWORD`, and `REPORTING_DB_PASSWORD` belong to the other roles. The pool user is the role name, not the bootstrap administrator.

`probeDatabase(role)` runs `SELECT 1` on that pool. It does not read a tenant table and does not set `app.business_id`. A failed probe throws `The database health probe failed.` and does not include the connection string.

```typescript
import { getPrismaClient, verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";

await withBusinessContext(verifiedBusinessId(membership.businessId), async (tx) => {
  return tx.site.findMany();
});
```

`verifiedBusinessId()` checks that the value is a UUID. The caller still has to verify that the authenticated user, or the trusted worker job, belongs to that business. The helper sets `app.business_id` for the transaction only. See `docs/DATABASE_RLS.md`.

## Versions

- Prisma ORM 7.10.1
- `@prisma/adapter-pg` 7.10.1
- `pg` 8.23.1

Prisma 8 is still a release candidate, so this package stays on Prisma 7. Prisma 7.10.1 prints a Node.js support warning on Node.js 26. `prisma validate` and `prisma generate` still completed successfully on Node.js 26.13.1.
