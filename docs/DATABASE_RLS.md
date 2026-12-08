# Row-Level Security

Business isolation uses the existing `businessId` column and the transaction setting `app.business_id`. There is no `tenantId` column.

Three layers stay separate:

| Layer | What it decides |
| --- | --- |
| Application RBAC | Whether this user may perform the action in the business. Roles are Business Owner, Supervisor, Receptionist, and Cleaner, stored in `UserRole`. |
| PostgreSQL service role | Whether this process may insert, update, delete, or only select. The logins are `app_api`, `app_worker`, `app_reporting`, `app_public_report`, and `app_migrator`. |
| Row-Level Security | Which rows that process can touch. A statement sees and writes only the current business. |

RLS does not choose the business role. The API still has to check membership and permissions before it calls the database.

## Business context

The setting is transaction-local. The third argument of `set_config` is `true`.

```sql
SELECT set_config('app.business_id', $1, true);
```

`public.current_business_id()` reads that setting and returns a `uuid`. A missing value, a blank value, text that is not a UUID, and the nil UUID all return NULL. Comparisons with NULL fail the policy, so the statement sees no rows and cannot write a row.

Application code uses one helper. The business id has to be verified before it is passed in: a `UserRole` membership for the signed-in user, or a business id already stored on a trusted worker job. A request parameter is not that check.

```typescript
import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";

const businessId = verifiedBusinessId(membership.businessId);
const sites = await withBusinessContext(businessId, (tx) => tx.site.findMany());
```

`withBusinessContext` opens a Prisma interactive transaction, runs the `set_config` statement with the business id as a bound parameter, and runs the callback on that same transaction client. When the transaction commits or rolls back, PostgreSQL discards the setting before the connection returns to the pool. Do not use `set_config(..., false)` for a request. That form would stay on the session and could leak into the next request on a pooled connection.

`withBusinessContext` uses the process pool. In the API that pool is `app_api`. The worker pool is `app_worker`, and each business-specific job passes the business id stored on that job. A reporting process uses `app_reporting`, calls the same helper, and remains select-only because that login has no insert, update, or delete grant. `app_public_report` has its own pool and cannot call this helper. The public-report function sets the business from the QR label. `DIRECT_DATABASE_URL` stays on `app_migrator` and is used only by Prisma migrations.

## What is installed now

`packages/database/prisma/migrations/20261130100000_rls_infrastructure/migration.sql` creates:

- `current_business_id()`
- `apply_business_rls(table, using_sql, check_sql, force)`
- `apply_direct_business_rls(table)` for a table whose `businessId` column is `uuid`
- `apply_business_root_rls(table)` for `Business`, which matches `id`

The business tables are not created by that migration. `packages/database/prisma/rls/business-policies.sql` is the catalog to run in the migration that creates them, after the `CREATE TABLE` statements and before the migration commits. `protect-audit-event.sql` and `submit-public-report.sql` go in that same migration.

A new business-owned table needs one `apply_direct_business_rls` or `apply_business_rls` call in its own migration. Later migrations must not drop `business_isolation`, disable Row-Level Security, or turn off `FORCE ROW LEVEL SECURITY` unless the change is a reviewed security migration.

`FORCE ROW LEVEL SECURITY` is on for business tables. The table owner, `app_owner`, is included in the policy, so an `app_migrator` session also sees no rows until the transaction sets `app.business_id`. Ordinary migration DDL is not filtered by row policies. Data repair sets the business context for one business at a time. A full-table repair on Azure is a short, reviewed `NO FORCE` window run by `app_migrator`, followed by `FORCE` again. Runtime roles cannot disable RLS, cannot set `row_security` off and still read rows, and cannot `SET ROLE` to `app_owner`.

The local Docker bootstrap user is a superuser, so it bypasses RLS. That is an official-image behavior and it is not available on Azure. Do not use that login for application queries.

## Policy shape

Direct tables use both `USING` and `WITH CHECK`:

```sql
"businessId" = public.current_business_id()
```

`businessId` is `uuid`, the same type as `current_business_id()`. A row whose `businessId` is another business is invisible. An insert or update that would store another business fails the check. Changing `businessId` to another business fails for the same reason.

Child tables use `EXISTS` against the parent. The parent primary key is indexed. Direct tables already have an index or unique constraint that starts with `businessId`, so the policy predicate can use that index. No extra business index is required for the current schema.

`QRLabel` and `Site` also have a `SELECT` policy named `owner_token_lookup` for `app_owner` only. `submit_public_report` is `SECURITY DEFINER`, owned by `app_owner`, with `search_path` fixed to `pg_catalog, public`. It reads the active label, sets `app.business_id` from that label's site, and inserts `PublicReport`. The caller cannot pass a business id. `EXECUTE` is granted to `app_public_report` and revoked from `PUBLIC` and the other runtime roles. Direct insert by `app_public_report` still fails RLS, because that role is not on the business policy.

`app_owner` can therefore read every site and QR label. It still cannot write those tables for a business unless the transaction context matches. This is the token-resolution exception. It is limited to those two tables.

## Table classification

| Table | RLS | Reason |
| --- | --- | --- |
| `Business` | Yes, on `id` | The business row itself. A context can read and write only its own id. Creating a business is a platform operation that sets the context to the new id in the same transaction. |
| `UserRole`, `BusinessOwnerProfile`, `SupervisorProfile`, `ReceptionistProfile`, `CleanerProfile` | Yes, direct `businessId` | Membership and profile rows belong to one business. Profile primary keys already lead with `businessId`. |
| `Site` | Yes, direct, with a supervisor check on write | `supervisorId` must be a supervisor profile in the same business. `owner_token_lookup` lets the public-report function read sites. |
| `Equipment`, `SupplyItem`, `SupplyRequest`, `Attachment`, `Invitation`, `Conversation`, `NotificationPreference`, `Subscription` | Yes, direct `businessId` | Each row carries `businessId`. Equipment, supply requests, and several other children also have composite foreign keys that keep the site in the same business. |
| `PublicReport` | Yes, direct, and the label must belong to the same site | Anonymous inserts go through `submit_public_report`. The table privilege `INSERT` for `app_public_report` is not enough once RLS is enabled. |
| `Notification` | Yes, direct, and the recipient must have a `UserRole` in the business | Stops a notification addressed to a user outside the business. |
| `AuditEvent` | Yes, direct `businessId` | Also append-only for runtime roles: no `UPDATE`, `DELETE`, or `TRUNCATE`. |
| `OutboxEvent` | Yes, when `businessId` is present | Null `businessId` rows are platform events. They match no business policy, so tenant sessions cannot see them. A later reviewed claim function is the place for platform-wide scheduling. Version 10 already calls for that function instead of a general RLS bypass. |
| `ShiftSchedule`, `InspectionTemplate`, `Inspection` | Yes, through `Site` | No `businessId` column. The policy follows `siteId`. |
| `SiteAssignment` | Yes, through the schedule's site and `CleanerProfile` | A cleaner profile from another business cannot be assigned. |
| `Attendance` | Yes, through the site, assignment, and cleaner | The attendance site, assignment, and cleaner have to belong to the current business. |
| `QRLabel` | Yes, through `Site`, plus owner token lookup | Staff queries stay inside the business. The public function resolves a token as `app_owner`. |
| `QRReplacement`, `EquipmentFault`, `EquipmentQRLabel`, `SupplyRequestLine`, `InspectionTemplateItem`, `InspectionItemResult`, `InspectionResponse`, `ConversationParticipant`, `Message`, `MessageRead`, `NotificationDelivery` | Yes, through the parent chain | Each policy requires the parent business to be the current business. Equipment faults also require the equipment's site. Supply lines require the item and the request to share a business. Conversation participants also require a `UserRole` in the business. |
| `User`, `AuthSession` | No | A person is a platform account and can belong to more than one business. Membership is `UserRole`. |
| `NotificationType` | No | Global catalog. It has no `businessId`. |
| `PushSubscription` | No | A device endpoint belongs to the user, not to one business. |
| `ProcessedEvent` | No | Worker deduplication is system state and has no `businessId`. It is not a tenant data table. Runtime roles can write it, so application code must not store tenant payloads there. |
| `_prisma_migrations` | No | Prisma migration history. Runtime roles have no privileges on it. |

Composite foreign keys already keep `Equipment`, `SupplyRequest`, and `PublicReport` on a site in the same business, and keep an inspection on a template and QR label at the same site. The policies above cover the relationships those foreign keys do not: supervisor, cleaner assignment, equipment fault site, public-report label, notification recipient, and conversation participant.

## Commands

From the repository root, with the Docker database running:

```powershell
pnpm db:provision-roles
pnpm db:migrate
pnpm db:test-roles
pnpm db:test-rls
```

`pnpm db:migrate` applies pending Prisma migrations as `app_migrator`. `pnpm db:test-roles` and `pnpm db:test-rls` create `cleaning_platform_role_test` and `cleaning_platform_rls_test`, then drop those databases. They compare the operational database's public table list before and after, and they do not drop operational tables.

## Local Docker and Azure Flexible Server

| Topic | Local Docker | Azure Flexible Server |
| --- | --- | --- |
| Administrator | `cleaning_platform_admin` is a superuser because the official image requires one. It bypasses RLS. | No superuser. An administrator with `CREATEROLE` runs `provision-roles.sql`. |
| Database name | `cleaning_platform` in this workspace. | Whatever the server was created with. The script uses `current_database()`. |
| Authentication | Passwords are SCRAM. The container trusts its own local socket. Host connections, including Windows on port 5433, require the password. | Azure manages `pg_hba`. Use the server's required TLS and SCRAM settings. |
| Event triggers | Not used. | Not available to a non-superuser, so audit protection is SQL in the migration and in the provisioning script. |
| RLS bypass | The bootstrap superuser bypasses policies. `app_owner` does not, because the tables use `FORCE`. | There is no superuser bypass. Do not grant `BYPASSRLS` to any application role. |
| Pooling | Prisma holds a small `pg` pool. Context is transaction-local, so a returned connection does not keep `app.business_id`. | Same rule when Azure transaction pooling is added later. Do not put the business id in a session-level setting. |
| Tests | `pnpm db:test-roles` and `pnpm db:test-rls` were run against this Docker cluster. | Not run. The SQL uses only features available on PostgreSQL 17 without superuser, apart from the tests themselves creating a database. |

## Assumptions and limits

- The Release 1 tables are described in `schema.prisma` and are not created in the operational database yet. The policies are version-controlled and tested on disposable fixture tables that use the same `businessId uuid` predicate. They are not installed on the production table names until that migration runs.
- `submit_public_report` is version-controlled and is not created until `QRLabel`, `Site`, and `PublicReport` exist. The RLS test uses a fixture function with the same ownership, `search_path`, execute grant, and token-to-business behavior.
- Several physical QR copies may still share a `tokenHash`. The function rejects a token that matches anything other than one active label.
- `OutboxEvent` rows with a null `businessId` are invisible to every business. Platform scheduling still needs the reviewed claim function from Version 10.
- `ProcessedEvent` is global. RLS does not isolate it.
- Application RBAC is not implemented. RLS will not stop a supervisor from calling an API action that the API itself fails to forbid, if that action only checks the business id.
- Azure behavior above is from Azure's published limits and from reading this SQL. It has not been executed on an Azure server.
