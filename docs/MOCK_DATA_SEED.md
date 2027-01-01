# Development mock data seed

This seed adds three fictional cleaning businesses to the local development database. It does not reset, truncate, or replace existing records.

## Safety

The command refuses to run unless all of the following are true:

- `APP_ENV` is `development` or `test`
- `MOCK_DATA_SEED` is `1`
- the database host is local
- the database name is `cleaning_platform`
- Stripe credentials are not live
- email delivery is not Azure
- blob storage, when configured, is the local Azurite account

## Commands

PowerShell:

```powershell
$env:APP_ENV = "development"
$env:MOCK_DATA_SEED = "1"
pnpm db:seed:mock:dry-run
pnpm db:seed:mock
pnpm db:seed:mock:validate
pnpm db:seed:mock:live-attendance
```

The password for every newly seeded primary account is `password`.

Login references are written to `apps/backend/seed-output/`. That directory is gitignored because it is development-only output.

Re-running `pnpm db:seed:mock` does not duplicate a business that was already created by this seed.
