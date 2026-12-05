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

`getPrismaClient()` reads `DATABASE_URL` when a process first asks for the client. The API process must set that to `app_api`. The worker process must set it to `app_worker`. `DATABASE_POOL_MAX` defaults to 5. One client is reused for the life of the process.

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
