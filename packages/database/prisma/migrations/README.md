# Prisma migrations

Role provisioning stays in `infrastructure/postgres/scripts/provision-roles.sql`. It is not a Prisma migration.

`20261130100000_rls_infrastructure` installs the Row-Level Security helpers only. It does not create business tables.

When the business schema is migrated:

1. Generate the table migration from `prisma/schema.prisma`.
2. In that same `migration.sql`, after every `CREATE TABLE` and before the migration commits, run `prisma/rls/business-policies.sql`.
3. Include `prisma/rls/protect-audit-event.sql` in that same migration.
4. Include `prisma/rls/submit-public-report.sql` in that same migration, after `QRLabel`, `Site`, and `PublicReport` exist.
5. Run `pnpm db:provision-roles` again so existing-object grants match the role script.

Do not drop `business_isolation`, disable Row-Level Security, or remove `FORCE ROW LEVEL SECURITY` in a later migration unless the change is a reviewed security migration. A new business-owned table needs `SELECT public.apply_direct_business_rls('public."TableName"');` or `apply_business_rls(...)` in the migration that creates it.

Apply migrations with the migrator URL:

```powershell
pnpm db:migrate
```

`DIRECT_DATABASE_URL` must be the `app_migrator` login. Runtime `DATABASE_URL` stays on `app_api` or `app_worker`.
