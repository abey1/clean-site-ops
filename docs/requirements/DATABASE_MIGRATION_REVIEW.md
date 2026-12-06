# Database migration review (proposed)

Status: proposed for product-owner approval. This document does not change `schema.prisma`, does not add a migration, and does not authorise one.

The operational database already contains the Release 1 tables from `20261205140000_business_schema`. The business tables were empty when last inspected. A later migration must still be written as if rows may exist.

Prisma can express new models, columns, and ordinary indexes. Partial unique indexes, check constraints that Prisma does not emit, security-definer functions, grants, and row-level security stay in custom SQL appended to the migration, using the same method as the existing RLS files.

## Comparison

| ID | Kind | What changes | Prisma or custom SQL | When | Approval |
| --- | --- | --- | --- | --- | --- |
| DB-01 | New entity | `AccountToken` | Prisma model, plus a partial unique index in SQL | Before verification or password reset | Awaiting approval |
| DB-02 | New column | `UserRole.deactivatedAt` and a check that an owner role stays active | Prisma column, plus a check in SQL | Before EMP-009 | Awaiting approval |
| DB-03 | Constraint and functions | Shared site QR identity on the existing `QRLabel` rows | Custom SQL trigger and function changes. No new table in the recommendation | Before shared QR, attendance scans, and public reports | Awaiting approval of this design, not a new entity |
| DB-04 | No schema change | Owner and employee registration transactions | Application transaction only | Increment 1 and Increment 2 | Behaviour is approved. No migration |
| DB-05 | Index only | `Attachment (status, createdAt)` for cleanup | Prisma index | With the first photograph slice | Awaiting approval |
| DB-06 | Constraints | Version 10 checks TEC-001 already listed | Custom SQL | Before those features are called done | Awaiting approval |
| DB-07 | Function | `submit_public_report` accepts many physical copies of one site | Custom SQL | With DB-03 | Awaiting approval |
| DB-08 | Function | Authorise one public upload for one new report | Custom SQL | With PUB-003 | Awaiting approval |
| DB-09 | Grants and RLS | New objects follow the six existing roles | Custom SQL in the same migration as the object | With each object | Awaiting approval |
| DB-10 | Optional check | `Subscription.status` allowed values | Custom SQL | Optional, with billing | Not required to start |

No archive tables, feature tables, or extra PostgreSQL roles are proposed.

## DB-01 — AccountToken

1. Identifier: DB-01.
2. Title: Store email-verification and password-reset tokens.
3. Stories: AUTH-002, AUTH-003, AUTH-007, AUTH-008, AUTH-013. Requirements: Q-013, Q-022.
4. Current behaviour: `User.emailVerifiedAt` exists. There is nowhere to store a hashed, expiring, single-use token. Putting the raw token on `User` would be unsafe.
5. Proposed behaviour: one `AccountToken` row per issued link.
6. Reason: the approved token rules cannot be enforced on `User` without storing a secret or losing history of replacement.
7. Entities: `AccountToken` belongs to `User`. It has no `businessId`. `Invitation` is unchanged.
8. Proposed columns:

| Column | Type | Null | Notes |
| --- | --- | --- | --- |
| `id` | uuid | no | Primary key |
| `userId` | uuid | no | Foreign key to `User`, `onDelete: Restrict` |
| `purpose` | enum `EMAIL_VERIFICATION` or `PASSWORD_RESET` | no | Not used for staff invitations |
| `tokenHash` | varchar(255) | no | Unique. The raw token is never stored |
| `expiresAt` | timestamptz | no | Copied from the environment lifetime at insert |
| `usedAt` | timestamptz | yes | Set once on success |
| `revokedAt` | timestamptz | yes | Set when a replacement is issued |
| `createdAt` | timestamptz | no | Default now |

9. Constraints and indexes: unique `tokenHash`. Partial unique index on `(userId, purpose)` where `usedAt` is null and `revokedAt` is null. That is the one live token. An expired row that has not been revoked still occupies that slot until the issuer revokes it inside the replacement transaction, so expiry alone does not allow a second live token. Index on `expiresAt` for housekeeping. Check `expiresAt > createdAt`.
10. Functions: none. Issuance and consumption are application transactions. Consumption is one `UPDATE` that matches the hash, a null `usedAt`, a null `revokedAt`, and `expiresAt` in the future. A second concurrent consumer updates zero rows.
11. Grants: `app_api` may `SELECT`, `INSERT`, and `UPDATE` (`usedAt`, `revokedAt` only, by column grant if practical). `app_worker` may `DELETE` expired rows during housekeeping, or `SELECT` plus `DELETE` of rows whose `expiresAt` is past and that are used or revoked. `app_public_report` and `app_reporting` receive nothing. No RLS, because there is no business column and an unauthenticated caller must not supply one. The API looks up by hash after it generated the token. Default privileges for `app_owner` must include this table the next time `provision-roles.sql` runs.
12. Existing records: none. No backfill.
13. Backfill: none.
14. Risks: a non-partial unique index on `(userId, purpose)` would block a second reset after the first was used. The partial index avoids that. Azure Flexible Server can create this index. No superuser is required.
15. Dependencies: none. It does not depend on DB-02.
16. Rollback: drop the table. No other table points at it.
17. Tests: two concurrent inserts of an unused token for one user and purpose, one succeeds. Two concurrent consumes, one succeeds. A password-reset token does not verify email. Raw token is absent from the row. Expired tokens can be deleted without deleting the user.
18. Increment: 0, before verification or reset code. Shells may start earlier.
19. Mandatory for those stories. Not mandatory for shells alone.
20. Approval: awaiting product-owner approval to migrate.

Illustrative model, not applied:

```prisma
enum AccountTokenPurpose {
  EMAIL_VERIFICATION
  PASSWORD_RESET
}

model AccountToken {
  id        String              @id @default(uuid()) @db.Uuid
  userId    String              @db.Uuid
  purpose   AccountTokenPurpose
  tokenHash String              @unique @db.VarChar(255)
  expiresAt DateTime            @db.Timestamptz(6)
  usedAt    DateTime?           @db.Timestamptz(6)
  revokedAt DateTime?           @db.Timestamptz(6)
  createdAt DateTime            @default(now()) @db.Timestamptz(6)

  user User @relation(fields: [userId], references: [id], onDelete: Restrict, onUpdate: NoAction)

  @@index([expiresAt])
  @@index([userId, purpose])
}
```

The partial unique index is custom SQL. Prisma's `@@unique` cannot express the `WHERE` clause.

### Why AccountToken and Invitation stay separate

`Invitation` is already business-scoped, has a role, an inviter, and a seven-day lifetime. It creates a membership. `AccountToken` is global, has no role, and proves control of an email address or resets a password. Mixing them would let a password reset look like a staff invitation, or force every verification email to name a business. Employee invitations continue to store only `Invitation.tokenHash`.

## DB-02 — UserRole.deactivatedAt

1. Identifier: DB-02.
2. Title: Deactivate one role without deleting it.
3. Stories: EMP-009, EMP-010, AUTH-012. Requirements: Q-006, Q-007 as corrected.
4. Current behaviour: `UserRole` has no inactive state. The only way to remove a role is to delete the row. The unique key `(userId, businessId, role)` would then prevent inserting the same role again as history. `User.accountStatus` and `User.disabledAt` are global. A business owner must not set them. AUTH-011 stays deferred.
5. Proposed behaviour: nullable `deactivatedAt`. Null means the role can be used. A timestamp means it cannot.
6. Reason: reactivation clears the timestamp on the same row. No second invitation is sent for a role the person already holds.
7. Entities: `UserRole` only. `User` gains no column and no `businessId`.
8. Column: `deactivatedAt timestamptz null`.
9. Check, in custom SQL: `role <> 'BUSINESS_OWNER' OR deactivatedAt IS NULL`. The existing unique key stays. No second status column is required.
10. Functions: none.
11. Grants: the column is part of the table. `app_api` already has `UPDATE` on business tables. RLS still restricts the row to the current business. `app_public_report` gets no access. No new policy. The owner-cannot-deactivate-self rule, and "not your own owner role", stay in the API because they depend on the signed-in user.
12. Existing rows: set `deactivatedAt` null. That matches "active". The tables were empty at the last inspection.
13. Backfill: `UPDATE` is unnecessary if the column is added nullable with no default other than null.
14. Risks: low. A session is global, one `AuthSession` per user. Deactivating one role must not delete that session when another role is still active. Each request checks the role. If every role is inactive, Q-027 decides the sign-in result. Do not invent it in the migration.
15. Dependencies: none relative to DB-01.
16. Rollback: drop the column and the check. Application code that reads it must be absent or tolerant.
17. Tests: owner role rejects a non-null timestamp. A cleaner role in business A can be inactive while the same user is an active cleaner in business B. Reactivation does not insert a row. AuditEvent is inserted by the API in the same transaction, using the existing append-only rules.
18. Increment: 2, with EMP-009. Not required for Increment 0 or 1.
19. Mandatory before role deactivation. Deferred until that slice.
20. Approval: awaiting product-owner approval to migrate.

## DB-03 — Shared site QR identity

1. Identifier: DB-03.
2. Title: One token, many physical site labels, one site.
3. Stories: SITE-010, SITE-011, PUB-004, ATT-001. Requirement: Q-004.
4. Current behaviour: `QRLabel.tokenHash` is indexed and not unique. Nothing stops two active rows with the same hash from pointing at different sites. `EquipmentQRLabel.tokenHash` is already unique. `submit_public_report` requires exactly one active row.
5. Proposed behaviour: keep `QRLabel` as the physical label. Do not add `SiteQrIdentity`. A trigger rejects an active label whose token hash is already active for another site. Replacement still uses `QRReplacement`. Confirmation, in one transaction, retires every active label with the old hash and activates the labels that carry the new hash. Retired rows stay.
6. Reason: the table already represents a physical copy. A second entity would be a new model and needs a separate decision.
7. Entities: `QRLabel`, `QRReplacement`. Equipment labels are not included.
8. No new columns. `tokenHash` stays non-unique so several physical copies can share it.
9. The trigger is the constraint. A unique index on `tokenHash` would forbid the approved sharing and must not be added.
10. The trigger is custom SQL, `BEFORE INSERT OR UPDATE`, security invoker, fixed `search_path`. It runs as the table owner through the migration role. DB-07 changes `submit_public_report`.
11. No new grants. RLS on `QRLabel` stays. The existing `owner_token_lookup` policy remains so the definer function can resolve a hash before the business setting is applied.
12. Existing rows: if any active hash maps to two sites, the trigger must be added only after those rows are repaired. At the last inspection there were no label rows.
13. Backfill: none while the table is empty. If rows appear first, a pre-check query is required.
14. Risks: triggers are visible to Azure Flexible Server and do not need superuser. A trigger is easier to forget than a unique index. Tests must cover two sites and two copies of one site.
15. Dependencies: DB-07 in the same migration.
16. Rollback: drop the trigger. The old function text must be kept in the migration history.
17. Tests: two active copies, one site, allowed. The same hash on two sites, rejected. Equipment token uniqueness unchanged. Replacement confirmation leaves only the new hash active.
18. Increment: 4, with site QR and public reports. Not before.
19. Mandatory before those stories are finished.
20. Approval: the recommendation awaits approval. The alternative below is not selected.

### Alternative, not recommended unless you approve a new entity

`SiteQrIdentity` would hold `businessId`, `siteId`, unique `tokenHash`, and status. Each `QRLabel` would point at one identity. Sharing and the one-site rule become foreign keys and one unique hash. The cost is a new table, a backfill, and changes to every label query. It is clearer and more invasive. It is not part of the requested migration until you approve it.

## DB-04 — Registration transaction, no new constraint

1. Identifier: DB-04.
2. Title: Do not commit a User without a membership.
3. Stories: AUTH-001, BUS-001, EMP-004.
4. Current behaviour: `User` has no required `UserRole`. The schema allows a user with zero roles. That remains true for a historical user whose roles were all deactivated.
5. Proposed behaviour: no new table, column, trigger, or deferred constraint. Owner registration inserts `User`, `Business`, owner `UserRole`, `BusinessOwnerProfile`, and incomplete `Subscription` in one transaction. A new employee inserts `User`, `UserRole`, and the role profile in one transaction. An existing employee only inserts the role. Rollback removes a new user.
6. Reason: a deferred trigger that demands a role on every commit would also reject a user whose last role was deactivated, which the decision says must be kept. The database should not delete that user or block the deactivation.
7. Entities: existing `User`, `UserRole`, `Business`, profiles, `Subscription`, `Invitation`.
8. No new attributes.
9. No new constraint.
10. No function.
11. No grant change. The API uses `app_api`. `User` stays without business RLS. The business rows use `withBusinessContext` in the same transaction.
12. Existing users: none expected. A future user with only inactive roles is valid data.
13. Backfill: none.
14. Risk: application code can still insert a lone user if it ignores the rule. A database test of the transaction, and a review of every `User` insert, is the control. A trigger was considered and rejected as the wrong lifetime rule.
15. Dependencies: Increment 1 for owners. Increment 2 for employees. DB-02 is not required to create the first owner role.
16. Rollback: not a migration.
17. Tests: failed owner registration leaves zero users. Invitation acceptance for a new email leaves zero users if the role insert fails. A second business adds a role and does not create a second user.
18. Increment: 1 and 2.
19. Mandatory behaviour. No migration.
20. Approval: the behaviour is approved. No migration approval is required for DB-04.

## DB-05 — Attachment cleanup index

1. Identifier: DB-05.
2. Title: Find expired pending uploads without a new column.
3. Stories: SEC-006, SYS-006, PUB-003. Requirements: Q-023, Q-025, Q-026.
4. Current behaviour: `Attachment` already has status, size, MIME type, storage key, thumbnail key, uploader, and soft delete. Status includes `PENDING_UPLOAD`, `PROCESSING`, `AVAILABLE`, `FAILED`, and `DELETED`. There is an index on `status` only.
5. Proposed behaviour: add `@@index([status, createdAt])`. Expiry is `createdAt` plus the environment duration. Upload authorisations are not stored as rows. They are short-lived signed URLs. Dimensions are checked in the worker and not stored. The stored object is the client-prepared photograph. `thumbnailStorageKey` stays for `thumbnail.webp`.
6. Reason: cleanup needs pending rows older than 24 hours. A width column is not required to reject an oversized decode.
7. Entities: `Attachment` only.
8. No new columns.
9. The composite index.
10. No function in this change. DB-08 covers public authorisation.
11. Grants unchanged. RLS unchanged. The worker uses `app_worker` and business context. Orphan blobs that have no row need the platform claim reviewed in SYS-006. That claim is not a new role.
12. Existing attachments: none expected. The index builds on an empty table quickly, and online on a small table later.
13. Backfill: none.
14. Risks: low. Do not delete a blob whose row is `AVAILABLE` or whose pending row is younger than `PENDING_UPLOAD_SECONDS`.
15. Dependencies: none. Useful when SYS-006 is built.
16. Rollback: drop the index.
17. Tests: a pending row older than the window is eligible. A younger pending row is not. An `AVAILABLE` row is not. Retrying the job does not delete twice.
18. Increment: with photographs, after public text reports.
19. Recommended, small, not a blocker for text reports.
20. Approval: awaiting approval to add the index.

## DB-06 — Version 10 constraints already identified

1. Identifier: DB-06.
2. Title: TEC-001 constraints.
3. Story: TEC-001. Version 10 section 27.5.
4. Current behaviour: ordinary unique indexes only. These gaps remain: more than one open attendance per cleaner, more than one active inspection template per site, more than one conversation initiator, `User.email` unique only as stored rather than `lower(email)`, composite foreign keys called out for QR replacement and public report labels, and the section 27.5 checks.
5. Proposed behaviour: custom SQL partial unique indexes and checks. Attendance timestamps do not change after checkout, enforced by a trigger rather than by Prisma.
6. Reason: the stories are already approved and the current schema does not enforce them.
7. Entities: `Attendance`, `InspectionTemplate`, `ConversationParticipant`, `User`, `QRReplacement`, `PublicReport`, `EquipmentFault`.
8. No new business columns.
9. Partial unique indexes and checks. The exact predicates must be copied from Version 10 section 27.5 when the migration is written, not invented again here.
10. Attendance immutability trigger only.
11. No RLS change. `app_migrator` applies the SQL. Runtime grants stay as they are.
12. Existing rows: the checks fail if violating rows exist. The last inspection found empty business tables. Re-check before applying.
13. Backfill: only if violating rows exist. None are known.
14. Risks: `CREATE UNIQUE INDEX` on `lower(email)` can fail if two casings exist. Azure supports these indexes. Do not use `prisma db push`.
15. Dependencies: can be split. Attendance index before attendance is called done. Template index before a second template version. It does not block Increment 0 or 1.
16. Rollback: drop the indexes and trigger. Application bugs that depended on duplicates would surface, which is the point.
17. Tests: second open attendance fails. Second active template for one site fails. Two emails that differ only by case fail.
18. Increment: with the feature that needs each constraint. Not all of DB-06 before Increment 0.
19. Mandatory before those features are finished. Deferred as a bundle until then.
20. Approval: awaiting approval to migrate, per constraint group.

## DB-07 — submit_public_report

1. Identifier: DB-07.
2. Title: Resolve one site from many physical copies.
3. Stories: PUB-004, PUB-002. Requirement: Q-004.
4. Current behaviour: the function counts active `QRLabel` rows by hash and raises unless the count is 1.
5. Proposed behaviour: many active rows with one hash and one site are one site. More than one site for that hash is an error. The function then sets the business and inserts `PublicReport`, as it does now.
6. Reason: shared physical copies are the approved model.
7. Entities: `QRLabel`, `Site`, `PublicReport`.
8. No new columns.
9. DB-03 is the write-side rule. This function is the read-side rule.
10. Replace the body of `public.submit_public_report`. Keep `SECURITY DEFINER` and `search_path`.
11. `EXECUTE` stays granted only to `app_public_report`. `PUBLIC` stays revoked. The function does not grant the role `SELECT` on the tables.
12. Existing function body is replaced. No row change.
13. Backfill: none.
14. Risks: a mistake in the function can disclose another tenant if it sets the wrong business id. The test must use two businesses.
15. Dependencies: DB-03 in the same release, preferably the same migration.
16. Rollback: restore the previous function body from the prior migration.
17. Tests: two copies, one report, one business. Two sites, no report. The caller cannot pass a business id.
18. Increment: 4.
19. Mandatory before shared QR reports.
20. Approval: awaiting approval to replace the function.

## DB-08 — Public upload authorisation

1. Identifier: DB-08.
2. Title: Authorise one photograph for one new report.
3. Stories: PUB-003, SEC-006. Requirements: Q-020, Q-023, Q-026.
4. Current behaviour: no function. `app_public_report` must not read businesses, sites, or old reports.
5. Proposed behaviour: a second definer function takes the token hash and the new report id. It checks that the report was just created from that token, then returns only the business id and attachment id needed for one upload path. It does not authorise an older report. Finalisation is a third narrow update, or the same function family, that marks the attachment only after the API has checked size, type, and pixel count. The signed URL lasts 600 seconds and is not stored.
6. Reason: the public role cannot be given general attachment access.
7. Entities: `PublicReport`, `Attachment`, `QRLabel`.
8. No new columns.
9. The report id is the authorisation scope.
10. New function or functions, `SECURITY DEFINER`, fixed `search_path`.
11. `EXECUTE` only for `app_public_report`. No table grants.
12. No row change until a report is uploaded.
13. Backfill: none.
14. Risks: a broad `SELECT` grant would undo the public-role design. The migration must not add one. Azure can run the function.
15. Dependencies: DB-07, and an `Attachment` insert path that still does not let the public role list attachments.
16. Rollback: drop the function.
17. Tests: the token cannot upload onto an older report. A failed upload does not create a second report. A second call after expiry fails.
18. Increment: photograph slice, after text reports.
19. Mandatory for public photographs. Not for text reports.
20. Approval: awaiting approval to add the function.

## DB-09 — Grants, RLS, and Azure limits

1. Identifier: DB-09.
2. Title: Privileges for every new object.
3. Stories: SEC-003, SEC-004, TEC-002.
4. Current behaviour: `provision-roles.sql` sets default privileges for future `app_owner` tables and repairs known exceptions. `AuditEvent` is insert and select for `app_api` and `app_worker`, with update and delete revoked. `User`, `AuthSession`, and `ProcessedEvent` have no business RLS. `app_public_report` has connect without temp, and execute on `submit_public_report` only.
5. Proposed behaviour: `AccountToken` is added to the provision script as an exception, like `AuditEvent`, so a later run does not leave worker or public-report delete rights that were not intended. Business tables keep `business_isolation`. No seventh role. No `app.user_id` policy. The bootstrap superuser remains local-only and is not an application login.
6. Reason: default privileges would otherwise give `app_api` full DML and might give the public role nothing, which is correct, or give the worker delete on token rows only if we grant it deliberately.
7. Entities: `AccountToken` and any new function.
8. Not a table.
9. Not an index.
10. No business function beyond DB-07 and DB-08.
11. This item is the grant list. `app_reporting` does not read tokens. `app_public_report` does not read users, attachments, or historical reports.
12. Re-running provision repairs grants. It does not delete business data.
13. Backfill: none.
14. Risks: event triggers were rejected earlier because they need superuser and Azure will not give the app that. Do not add them. The provision script is the repair path.
15. Dependencies: the migration that creates `AccountToken` must include its grants before commit, and the provision script must be updated in the same change so a later provision does not widen them.
16. Rollback: drop the grants with the table.
17. Tests: the existing role test and RLS test, plus token privileges and the public role's lack of attachment select.
18. Increment: with DB-01 and DB-08.
19. Mandatory whenever those objects are created.
20. Approval: included in the approval of DB-01 and DB-08.

## DB-10 — Optional subscription status check

1. Identifier: DB-10.
2. Title: Limit `Subscription.status` to the five names.
3. Stories: SUB-004, SUB-005.
4. Current behaviour: `status` is `varchar(40)`.
5. Proposed behaviour: a check constraint for `incomplete`, `active`, `past_due`, `canceled`, and `unpaid`. Unknown Stripe statuses are mapped to `incomplete` by the application before insert. The raw provider value is logged, not stored in a new column.
6. Reason: a bad status string would be treated as not active, but a constraint makes that mapping obvious.
7. Entities: `Subscription`.
8. No new column.
9. One check.
10. None.
11. None.
12. Empty table, so the check is safe. If a bad value exists later, the migration fails until it is mapped.
13. Backfill: map unknown values to `incomplete` only if any exist.
14. Risks: low.
15. Dependencies: none.
16. Rollback: drop the check.
17. Tests: a sixth status is rejected.
18. Increment: 1, if convenient. Not required to open a business.
19. Optional.
20. Approval: not requested as part of the first migration. Ask again if you want it in DB-01's migration.

## Sequence

| Order | Change | Needed before |
| --- | --- | --- |
| 1 | DB-01 and its DB-09 grants | Verification and password reset. Not before shells |
| 2 | None | Increment 1 owner registration. DB-04 is a transaction, not a migration |
| 3 | DB-02 | Deactivate or reactivate a role |
| 4 | DB-06 pieces that the slice needs | Calling attendance or inspections finished |
| 5 | DB-03 and DB-07 | Shared QR scans and text public reports |
| 6 | DB-05 and DB-08 | Photographs |
| 7 | DB-10 | Optional, any time after billing starts |

The first development increment needs no migration to build shells. It needs DB-01 before the first verification or reset token is stored. It must not insert a User. Owner registration, Increment 1, needs no further migration.

## What is not proposed

- `businessId` on `User`.
- A database trigger that deletes a user with no active role.
- A new site QR table, unless you reject the DB-03 recommendation and approve the alternative.
- Image width and height columns.
- Stored upload URLs.
- Feature, plan, or invoice tables.
- Archive tables or automated personal-data deletion.
- A seventh PostgreSQL role.
- Event triggers.
