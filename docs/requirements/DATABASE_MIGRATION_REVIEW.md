# Database migration plan

Status: DB-01 through DB-10, Q-027, and Q-028 are approved. Migration `20261206193000_account_token_and_integrity` is already applied. It covered the schema changes then in `schema.prisma`, plus the email, subscription, QR, and AccountToken SQL. Do not apply that migration again. `20261206210300_one_pending_qr_replacement` and `20261206210400_photograph_maximum` are applied, with `20261206210500_photograph_count_uses_business` so the count sees the row's business under row security. `labelNumber`, `locationDescription`, and `installedAt` stay. The signed upload function is not created.

Data Dictionary Version 10 stays the source model. The amendment register below records the corrections. The PDF is not edited.

The business tables were empty when last inspected. Every uniqueness or check migration must count conflicting rows first and stop if any exist. Do not delete, merge, or rewrite those rows inside the migration.

## Version 10 amendment register

| ID | Version 10 text | Approved correction | Migration effect |
| --- | --- | --- | --- |
| A-01 | Section 6.1. `QRLabel` is one physical label. `labelNumber` and `locationDescription` distinguish copies. Several copies may share one identity. | One `QRLabel` row is the logical identity for the whole site. Printed copies are the same row and are not tracked. | No column is dropped in the approved migrations. See the unapproved column note under DB-03. |
| A-02 | Section 6.1. `tokenHash` is unique per distinct identity, while the physical-copy wording allows many rows. | `tokenHash` is unique on every row, including retired rows. A retired token is not reused. A site has at most one `ACTIVE` row. | Unique index and partial unique index. No trigger. No `SiteQrIdentity` table. |
| A-03 | Section 6.1 status includes `DAMAGED`. | The replacement workflow uses `PENDING`, `ACTIVE`, and `RETIRED` only. `DAMAGED` stays in the enum because removing it was not approved. A `DAMAGED` row is not `ACTIVE` and cannot authorise a scan. | No enum change. |
| A-04 | Section 6.2 replacement. | Unchanged. `PENDING`, `CONFIRMED`, and `CANCELLED` only. No `IN_PROGRESS` or `PENDING_CONFIRMATION`. | No new replacement status. |
| A-05 | Earlier requirements note that reactivation clears `UserRole.deactivatedAt` without an invitation. | Withdrawn. Restoration sends a new invitation. Acceptance clears the timestamp on the existing row. | Column still added. The behaviour is application code. |
| A-06 | Section 27.2 worker resizes the upload. | Unchanged from Q-025. The PWA prepares the photograph. The worker writes `thumbnail.webp` and does not recompress the stored original. | No schema change. |

## Approval register

| ID | Decision |
| --- | --- |
| DB-01 | Approved. `AccountToken` for email verification and password reset. Hash only. 24 hours and 1 hour. One live token per user and purpose. Consume the token in the same transaction as the email or password change. Password reset revokes `AuthSession`. Invitations stay separate. Least privilege. Provisioning must not widen the grants. |
| DB-02 | Approved. `UserRole.deactivatedAt`. One role in one business. The owner role cannot be deactivated. The User row stays. Other businesses stay. The role fails on the next request, including an unexpired access token. Deactivation and restoration are audited. Restoration is a new invitation, not a direct clear. |
| DB-03 | Approved. Logical site QR identity. Unique `tokenHash`. One `ACTIVE` label per site. Version 10 replacement transaction kept. Equipment QR is unchanged. No new table and no cross-row trigger. |
| DB-04 | Approved. No migration. Owner registration and new-employee acceptance are single transactions. Increment 0 does not insert a User. |
| DB-05 | Approved. Index `(status, createdAt)` on `Attachment` only. Apply with the photograph increment. |
| DB-06 | Approved. Version 10 section 27.5 constraints, reconciled with DB-03. Email uniqueness before owner registration. Other constraints with their increments. Stop if existing rows conflict. |
| DB-07 | Approved as a review. The current `submit_public_report` already requires one `ACTIVE` row, rejects other statuses, and does not take a caller business id. No body rewrite. |
| DB-08 | Approved as Option C, with Q-029. The backend verifies a signed upload token, then calls the restricted function. Each purpose allows at most three photographs. No new table or column. The count trigger is applied. The upload function is not written. |
| DB-09 | Approved. Six roles only. Grants and RLS in the same migration as the object. No event triggers. |
| DB-10 | Approved. `Subscription.status` stays `varchar(40)`. Check constraint for the five internal statuses. Apply before owner registration. Unknown Stripe statuses map to `incomplete` in TypeScript. |
| Q-027 | Approved. No active membership means no sign-in, with the message recorded in AUTH-004. History is kept. Another active business can still be selected. Invitation acceptance does not need that sign-in. |
| Q-028 | Approved as Option C. Signed token, 600 seconds, purpose `PUBLIC_REPORT_PHOTO`. Secret is `UPLOAD_TOKEN_SIGNING_KEY`. Not stored. |

## Schema change register

| Kind | Item | Status |
| --- | --- | --- |
| New table | `AccountToken` | Approved. M1. |
| New column | `UserRole.deactivatedAt` | Approved. M4. |
| New index | `AccountToken` partial unique `(userId, purpose)` where unused and unrevoked; `expiresAt` | Approved. M1. Custom SQL for the partial index. |
| New index | `Attachment (status, createdAt)` | Approved. M6. |
| New constraint | Unique `lower(User.email)` | Approved. M2. Custom SQL. |
| New constraint | `Subscription.status` in the five names | Approved. M3. Custom SQL. |
| New constraint | Unique `QRLabel.tokenHash` | Approved. M5. Replaces the non-unique index. |
| New constraint | One `ACTIVE` `QRLabel` per `siteId` | Approved. M5. Partial unique index. |
| New constraint | `QRReplacement.newQRLabelId` belongs to the same site | Approved. M5. Custom SQL composite foreign key. Version 10 already requires it. The old-label foreign key already uses `(oldQRLabelId, siteId)`. |
| New constraint | One open attendance, attendance immutability, one active inspection template, one conversation initiator, and the other section 27.5 checks | Approved. Split across later increments. Predicates come from Version 10, not from this plan. |
| Function | `submit_public_report` | No body change. Optional comment in M5. |
| Function | Public upload authorisation | Approved. Called only after the signed token is valid. Not written yet. |
| Function | Expired-token cleanup, granted only to `app_worker` | Approved with DB-01 so the worker does not receive table-wide `DELETE`. |
| Permissions | AccountToken grants; re-apply them from the provision script as an exception | Approved. M1, and the script change in the same implementation. Do not edit the script in this documentation task. |
| Application only | Registration transactions, invitation reactivation, Q-027 sign-in refusal, Stripe status mapping, QR confirmation order | Approved. No migration for DB-04. |
| Not approved | Dropping `labelNumber`, `locationDescription`, or `installedAt` | See DB-03. Do not migrate. |
| Applied index | One PENDING QR replacement per site | Q-031. `20261206210300_one_pending_qr_replacement`. Partial unique index on `QRReplacement (siteId)` where status is PENDING. |
| Applied trigger | At most three photographs per parent and purpose | Q-029. `20261206210400_photograph_maximum` and `20261206210500_photograph_count_uses_business`. A unique index cannot express this count. |
| Not approved | Upload-token hash column | Option B. Not used. The token is signed and not stored. |

## DB-03 — Logical QRLabel

A site displays the same code in several places. The database stores one `QRLabel` for that code. It does not store entrance, kitchen, or reception as separate rows.

Rules enforced by indexes:

- `UNIQUE (tokenHash)` on every row. A retired hash cannot be inserted again.
- Partial unique index on `(siteId)` where `labelStatus = 'ACTIVE'`.

`PENDING` and `RETIRED` history remains. Confirmation updates the old row to `RETIRED` before it updates the new row to `ACTIVE`, in one transaction, with a lock on the current active row. Cancellation leaves the old row `ACTIVE` and must not set the generated row to `ACTIVE`. The one-active index is the database backstop. The generated row stays out of service because only `ACTIVE` resolves a scan.

`EquipmentQRLabel.tokenHash` is already unique. Equipment reprint uses the same token. It does not use `QRReplacement`.

`submit_public_report` counts `ACTIVE` rows for the hash and raises unless the count is one. It then reads the site and business from that row, sets `app.business_id` inside the function, and inserts `PublicReport`. The caller has no business argument. `PENDING` and `RETIRED` do not match. `SECURITY DEFINER` and `search_path = pg_catalog, public` are already set. `PUBLIC`, `app_api`, `app_worker`, and `app_reporting` cannot execute it. `app_public_report` can. No body change is required. M5 may replace the comment so the count is not read as a physical-copy rule.

### Columns that do not match the logical model

These columns come from Version 10 section 6.1 and are still in `schema.prisma`. They are not removed.

| Column | Why it conflicts | Proposal, not approved |
| --- | --- | --- |
| `labelNumber` | Defined as the number of a physical copy within the site. | Stop using it as a copy count. A later approval can drop it or keep it as the sequence of logical identities (1, 2, 3). |
| `locationDescription` | Defined as the physical position of one copy. | Stop requiring a location in order to save the identity. A later approval can make it optional or drop it. |
| `installedAt` | Defined as the installation time of a physical label. | Keep for now. It can record when the printed copies of this one identity were put in place. Dropping it needs approval. |
| `printedAt` | Print time of the code. | Keep. It still describes the one identity. |

`DAMAGED` stays in `QrLabelStatus`. The replacement workflow does not use it. Removing the value is not approved.

### Concurrency control that is not yet approved

Two supervisors could start two replacements for one site. Each would insert a `PENDING` label and a `PENDING` replacement. Confirmation of both cannot create two `ACTIVE` labels, because of the partial index, but the second confirmation would fail mid-transaction and leave a generated label that must not become active.

Q-031 approves that index. `20261206210300_one_pending_qr_replacement` adds it and stops if any site already has two PENDING replacements. No rows are deleted to make it fit.

## DB-08 and Q-028

Option C is approved. The site QR token still only identifies the site. It does not authorise a photograph.

After the report commits, the API signs a token with HMAC-SHA256. The signed claims are the report id, the business id copied from that report, the purpose `PUBLIC_REPORT_PHOTO`, and an expiry 600 seconds later. `UPLOAD_TOKEN_SIGNING_KEY` is the secret. It is not stored in PostgreSQL and is not sent to the browser. The browser receives only the signed token.

The API checks the signature, purpose, and expiry before it calls the restricted function. The function confirms that the report exists and that its business id equals the signed claim. A caller-supplied business id cannot replace the report's business. `app_public_report` still receives no general `SELECT`.

Each selected photograph gets its own pending attachment and its own signed token. The SAS is limited to that attachment's blob path. Its expiry is the earlier of the signed expiry and `UPLOAD_AUTHORISATION_SECONDS`.

Q-029 sets the maximum at three photographs for each purpose on a parent record. A unique index cannot express that maximum. The upload function locks the parent, counts non-deleted photographs of that purpose, and rejects a fourth. A trigger repeats that count so a direct insert cannot bypass the function. A retry reuses the same attachment while it is not AVAILABLE. An AVAILABLE attachment cannot be overwritten. Anonymous public photographs and a cleaner's completion photographs are counted separately. The same maximum applies to a fault, an inspection, and an inspection response. Inspection before-photos and after-photos share the inspection's three.

No new table or column. The one-row anonymous index is withdrawn. The trigger is in `20261206210400_photograph_maximum`. `20261206210500_photograph_count_uses_business` sets `app.business_id` from the attachment before counting, because the function runs as the table owner and row security would otherwise hide the rows. If any parent already has more than three photographs of one purpose, the migration stops and does not delete them. The signed upload function is still not written.

## Migration sequence

Each migration is one reviewable change. Grants for a new object are in that same migration. `provision-roles.sql` is updated in the same implementation so a later run reapplies the exception. Azure Flexible Server can create these indexes, checks, and functions. No superuser and no event trigger is required. Role tests use isolated objects or an isolated database, not application tables.

### M1 — AccountToken. Increment 0. First migration.

- Decisions: DB-01, DB-09.
- Stories: AUTH-002, AUTH-003, AUTH-007, AUTH-008, AUTH-013.
- Depends on: nothing.
- Prisma: model and enum as already sketched. The partial unique index is custom SQL.
- Data check: none. The table is new.
- Grants: `app_api` `SELECT` and `INSERT`. `UPDATE` only of `usedAt` and `revokedAt`. No `DELETE`. `app_worker` executes only a cleanup function that deletes rows already expired and already used or revoked. `app_reporting` and `app_public_report` receive nothing. `PUBLIC` receives nothing. No RLS. The lookup is by hash, not by a caller-supplied business id.
- Tests: one live token per user and purpose; concurrent issue; concurrent consume; consume and password change in one transaction; reset revokes `AuthSession`; raw token absent; a second provision run does not grant `DELETE` to `app_api` or `SELECT` to the public role.
- Rollback: drop the cleanup function and the table.
- Why first: verification and reset are the first Increment 0 features that need a new table. Registration constraints belong to Increment 1 and are not mixed in.

Shells, pools, and health checks may be built before M1. They must not insert a User and must not store a token on `User`.

### M2 — Case-insensitive email. Before Increment 1.

- Decisions: DB-06.
- Stories: AUTH-001, BUS-001, EMP-004.
- Depends on: a conflict query, not on M1.
- Custom SQL: unique index on `lower(email)`. Keep the existing unique constraint on the stored value.
- Data check: group by `lower(email)`. If any group has more than one row, stop.
- Grants: none.
- Tests: `Owner@site.test` and `owner@site.test` cannot both exist.
- Rollback: drop the index.
- Why here: owner registration inserts the email. The check must already exist.

### M3 — Subscription status check. Before Increment 1.

- Decisions: DB-10.
- Stories: BUS-001, SUB-004, SUB-005.
- Depends on: a conflict query.
- Custom SQL: check `status` in `incomplete`, `active`, `past_due`, `canceled`, `unpaid`. The column stays `varchar(40)`. No PostgreSQL enum.
- Data check: list any other status. If any exist, stop. Do not rewrite them in the migration.
- Grants: none.
- Tests: a sixth value is rejected. Application mapping of unknown Stripe statuses to `incomplete` is a code test, not part of this migration.
- Rollback: drop the check.
- Why separate from M2: email and subscription are different tables and different reviews. Both must be applied before registration code.

Increment 1 then uses existing tables in one transaction: `User`, `Business`, owner `UserRole`, `BusinessOwnerProfile`, and `Subscription` with status `incomplete`. Email verification and Checkout run after commit. No further migration is required for that transaction.

### M4 — Role deactivation. Increment 2.

- Decisions: DB-02.
- Stories: EMP-009, EMP-010, EMP-004, AUTH-012, AUTH-004.
- Prisma: nullable `deactivatedAt`.
- Custom SQL: check that a `BUSINESS_OWNER` row has `deactivatedAt` null. The unique key `(userId, businessId, role)` stays.
- Data check: none on an empty column. Existing rows are active because the new value is null.
- Grants: existing `app_api` update on the business table. RLS unchanged.
- Tests: owner row rejects a timestamp. A cleaner role in one business can be inactive while the same user is active in another. Acceptance of a restoration invitation clears the timestamp and does not insert a second row. The next request with an old access token fails for that role.
- Rollback: drop the check and the column before any application reads it.
- Application, not SQL: the owner issues the invitation. The owner does not clear the column from a bypass screen. AuditEvent is inserted in the same transaction. Q-027 refuses sign-in when every role is inactive.

### M5 — Site QR identity. Increment 4.

- Decisions: DB-03, DB-07, the QR part of DB-06.
- Stories: SITE-010, SITE-011, PUB-004, ATT-001, QLT-003.
- Custom SQL: unique `tokenHash`; drop the non-unique `tokenHash` index; partial unique `(siteId)` where `labelStatus = 'ACTIVE'`; composite foreign key so `newQRLabelId` and `siteId` reference `QRLabel (id, siteId)`. Optional comment on `submit_public_report`.
- Data check: duplicate hashes, and sites with more than one `ACTIVE` row. If either exists, stop.
- Grants: unchanged. The function grants stay as they are.
- Tests: second active label for one site fails. Reusing a retired hash fails. Two sites cannot share a hash. Confirmation of a replacement leaves one active label. A cancelled generated label does not resolve a public report. Equipment uniqueness is unchanged. The public role still cannot select `QRLabel`.
- Rollback: drop the new indexes and foreign key and recreate the old non-unique index. Do this only if no new rows rely on the unique token.
- The one-pending-replacement index from Q-031 is applied in `20261206210300_one_pending_qr_replacement`. Column drops remain unapproved. `labelNumber`, `locationDescription`, and `installedAt` stay.

Attendance immutability and the one-open-attendance index are a separate migration in the same increment, because they are Version 10 attendance rules rather than QR rules. Inspection-template and conversation-initiator indexes wait for those features. Each one starts with a conflict query.

### M6 — Attachment cleanup index. Photograph increment, after text reports.

- Decisions: DB-05.
- Stories: SYS-006, SEC-006.
- Prisma: `@@index([status, createdAt])`.
- No new column.
- Data check: none. An index does not reject rows.
- Tests: the cleanup job selects pending rows older than `PENDING_UPLOAD_SECONDS` and skips `AVAILABLE` rows.
- Rollback: drop the index.

### M7 — Photograph maximum and public upload function. Before photograph uploads are coded.

- Decisions: DB-08, Q-028, Q-029.
- Stories: PUB-003, PUB-009, EQP-006, QLT-006, QLT-008, SEC-006.
- Depends on: the applied attachment table. Not on a new column.
- Custom SQL: the count trigger is applied in `20261206210400_photograph_maximum` and corrected in `20261206210500_photograph_count_uses_business`. The one-pending QR replacement index is applied in `20261206210300_one_pending_qr_replacement`.
- Data check: any parent with more than three photographs of one purpose. If any exist, stop.
- Function: `authorise_public_report_upload`, `SECURITY DEFINER`, fixed `search_path`. `EXECUTE` only for `app_public_report`. `PUBLIC` revoked. No table `SELECT` for that role. Staff photographs use the authenticated API and the same count.
- Grants: re-run provisioning so the new function is not granted to `app_api` or `app_reporting`.
- Tests: one, two, and three photographs succeed. The fourth fails. Two concurrent fourth inserts cannot both succeed. A replay does not change an AVAILABLE row. An expired token never reaches the function. Completion photographs do not consume the anonymous public count.
- Rollback: drop the function and the trigger.
- Not included: a stored token hash, message attachments, or a business-logo change.

`20261206193000_account_token_and_integrity` already applied the earlier schema changes, including AccountToken, `deactivatedAt`, the email and subscription checks, the QR indexes, and the attachment cleanup index. M1 through M6 in the sections above describe that applied work. Do not generate them again.

## Readiness

Text reports, registration, and account tokens do not need another migration. The photograph count and the one-pending replacement index are applied. Public photograph uploads still need `authorise_public_report_upload` before they are coded. Application code is not started by this update.
