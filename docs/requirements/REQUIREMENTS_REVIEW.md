# Requirements review (proposed)

Status: product-owner decisions Q-001 through Q-024 are applied to the backlog. This document is still not an instruction to implement, migrate, or commit.

## Decisions applied on 6 December 2026

Q-001 through Q-031 are resolved at the level in `OPEN_REQUIREMENTS_QUESTIONS.md`. Photograph sets allow at most three. Messages are text only. One site QR replacement may be pending. PRV-003 is not current work. Stripe remains in the sandbox. Owner registration commits the User and the business membership together. A user with no active membership cannot sign in. Restoring a deactivated role requires a new invitation. A public photograph uses a signed upload token. Each photograph set allows at most three. No open question currently blocks a story.

The backlog is 162 stories. 144 are Release 1. 18 are deferred. 95 have the database table they need and no application behaviour. 49 are not started. None are blocked. Priorities are P0 24, P1 112, P2 8, and P3 18.

95 + 49 + 18 = 162. 144 + 18 = 162. 24 + 112 + 8 + 18 = 162. MSG-005 moved to deferred. PUB-003 stays not started.

### Configuration recorded for later implementation

No new package is added. The API shell in TEC-003 will own one startup validator and will call the existing billing reader for the Stripe subset. `.env.example` lists the approved names. Real secrets stay in `.env`, which is not committed. The current billing reader checks that a secret and price ids exist. It does not yet reject a test key when `APP_ENV` is production, or a live key when `APP_ENV` is development.

| Name | Unit or kind | Approved value | Sensitive | Who reads it |
| --- | --- | --- | --- | --- |
| `APP_ENV` | `development` or `production` | Required | No | API, worker |
| `STRIPE_SECRET_KEY` | Stripe secret or restricted key | Already in local `.env`. Prefix must match `APP_ENV`. | Yes | API only |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret | Required before the webhook route runs. Missing today. | Yes | API only |
| `STRIPE_PRICE_BASIC`, `STRIPE_PRICE_BUSINESS`, `STRIPE_PRICE_PROFESSIONAL` | Stripe price id | Sandbox ids are in local `.env`. Production uses a different set. | No, but environment-specific | API |
| `STRIPE_PORTAL_CONFIGURATION_ID` | Portal configuration id | Sandbox id is in local `.env`. | No, but environment-specific | API |
| `INVITATION_LIFETIME_SECONDS` | Seconds | 604800 | No | API |
| `EMAIL_VERIFICATION_LIFETIME_SECONDS` | Seconds | 86400 | No | API |
| `PASSWORD_RESET_LIFETIME_SECONDS` | Seconds | 3600 | No | API |
| `ATTACHMENT_MAX_BYTES` | Bytes | 5242880 | No | API, worker. The PWA receives the number, not the env file. |
| `PHOTO_MAX_ATTACHMENTS` | Count | 3. A submission may use 1 or 2. It replaces the public-only count of 1. | No. The PWA may receive it. | API, PWA |
| `STORAGE_ACCOUNT_NAME`, `STORAGE_CONTAINER`, `STORAGE_BLOB_ENDPOINT` | Azure Blob | Named in Version 10. Not in `.env.example` before this decision. | Account name is not a secret. | API, worker |
| `AZURITE_ACCOUNT_NAME`, `AZURITE_ACCOUNT_KEY` | Local emulator only | Development only. Production must not require them. | The key is a local secret. | API, worker, local Azurite |
| `IMAGE_OUTPUT_MAX_EDGE_PX` | Pixels | 1920 | No. The PWA may receive it. | API, PWA |
| `IMAGE_OUTPUT_WEBP_QUALITY_PERCENT` | Percent | 80, meaning quality 0.8 | No. The PWA may receive it. | API, PWA |
| `IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT` | Percent | 70 | No. The PWA may receive it. | API, PWA |
| `IMAGE_MAX_DECODED_PIXELS` | Pixels | 24000000 | No. Server enforcement. | API, worker |
| `UPLOAD_AUTHORISATION_SECONDS` | Seconds | 600 | No | API |
| `DOWNLOAD_AUTHORISATION_SECONDS` | Seconds | 300 | No | API |
| `PENDING_UPLOAD_SECONDS` | Seconds | 86400 | No | Worker |
| `ORPHAN_BLOB_GRACE_SECONDS` | Seconds | 86400 | No | Worker |
| `UPLOAD_TOKEN_SIGNING_KEY` | HMAC secret | Required before public photograph upload. Not created by this documentation change. | Yes. The PWA must not receive it. | API |

JPEG, PNG, and WebP, including their byte signatures, are TypeScript constants. Subscription entitlements stay in the entitlement service. User preferences stay in PostgreSQL. The retention policy stays in controlled documents.

Version 10 already names `SERVICE_BUS_NAMESPACE`, `NOTIFICATION_QUEUE`, `MEDIA_QUEUE`, `MAINTENANCE_QUEUE`, and `WEB_ORIGIN`. They are not created by this decision and are not duplicated here.

Q-025 and Q-026 values are approved and listed in `.env.example`. The local `.env` was not changed. The full migration proposal is `DATABASE_MIGRATION_REVIEW.md`. It is not authorised to run.

### Conflict with Version 10 section 27.2

Version 10 has the worker resize and thumbnail the upload. The new decision moves routine resizing and compression to the PWA and forbids routine backend recompression of the stored original. The thumbnail is not removed. The worker still checks the bytes, rejects a decoded image above 24 megapixels, writes `thumbnail.webp`, and only then marks the attachment available. The stored object remains the prepared upload, at `businesses/{businessId}/attachments/{attachmentId}/original.ext`.

Version 10 section 28 illustrative archive ages are not retention periods. The approved technical periods that remain are 30 days for published outbox events and at least 90 days for processed identifiers.

## Decisions applied on 5 December 2026

The original twenty questions were resolved on 5 December 2026. Q-021 through Q-024 were still open then. They are resolved above.

The backlog at that point was 156 stories: the previous 155, plus AUTH-013. 139 were Release 1. 17 were deferred. None were blocked then. 95 had the database table they needed and no application behaviour. 44 were not started. Those counts are historical. The 6 December counts above replace them.

Release 1 now includes self-service password reset, email verification, one-role deactivation, role change by invitation, shared site QR identity, subscription checks on every protected request, and a central TypeScript entitlement service. It still excludes platform administration, ownership transfer, operational email, reporter email, exports, and self-serve deletion.

### Required later schema changes

These changes are approved in `DATABASE_MIGRATION_REVIEW.md`. Do not generate the migrations until implementation is explicitly requested.

| Change | Why |
| --- | --- |
| `AccountToken` | Approved as DB-01. Email verification and password reset. Hash only. One live token per user and purpose. Consumption and the email or password change share one transaction. Invitations stay on `Invitation`. |
| `UserRole.deactivatedAt` | Approved as DB-02. The owner sets it to deactivate another person's role in that business. Restoring it requires a new invitation. Acceptance clears the timestamp on the same row. |
| Site QR identity | Approved as DB-03. One logical `QRLabel` per active site identity. `tokenHash` is unique. One ACTIVE row per site. Physical copies are not rows. Equipment tokens stay unique and are not replaced by this workflow. |
| `Subscription.status` check | Approved as DB-10. The column stays `varchar(40)`. The check allows only `incomplete`, `active`, `past_due`, `canceled`, and `unpaid`. It is applied before owner registration. |

Stripe status mapping: `active` stays active. `past_due`, `canceled`, and `unpaid` keep those names. `incomplete` and `incomplete_expired` become `incomplete`. Any other provider status, including `trialing` and `paused`, is stored as `incomplete` and is not operational access. The raw provider value is logged by the webhook handler and is not a new column. A Checkout success redirect does not change status.

### Required later database functions

`submit_public_report` already requires exactly one ACTIVE `QRLabel` for a token and ignores PENDING and RETIRED rows. That matches the corrected logical identity. The function body does not need a rewrite. A comment may be updated with the unique indexes so the count is not read as a physical-copy rule.

Public photo upload still needs the restricted function and the anonymous-photo partial unique index. Q-028 Option C is the binding: the backend verifies a signed token before calling that function. The token is not a database column. Staff completion photographs are outside the unique index.

No seventh PostgreSQL role is added. `app.user_id` and `app.role` stay unused. Staff checks, site checks, participant checks, and subscription checks stay in the API.

### Notification catalogue to seed later

| Code | Classification | Channel note |
| --- | --- | --- |
| `SUPPLY_REQUEST_SUBMITTED` | OPTIONAL | In-app where the plan allows a centre |
| `SUPPLY_REQUEST_DECIDED` | OPTIONAL | Same |
| `EQUIPMENT_FAULT_REPORTED` | OPTIONAL | Same |
| `EQUIPMENT_FAULT_COMPLETED` | OPTIONAL | Same |
| `INSPECTION_RESPONSE_SUBMITTED` | OPTIONAL | Same |
| `PUBLIC_REPORT_RECEIVED` | REQUIRED | Alert on every plan. Centre only on Business and Professional |
| `ATTENDANCE_CHECKOUT_REMINDER` | REQUIRED | Same |
| `MESSAGE_RECEIVED` | OPTIONAL | Push only on Professional, and only when enabled |

`defaultEmailEnabled` is false for every type. Release 1 account mail is invitation, activation, verification, and password reset. It is not a `NotificationType`.

### What the current implementation does not match

The tables for the Release 1 entities exist. These approved behaviours do not:

- No `AccountToken` table, so verification and reset cannot be stored safely.
- `UserRole` has no inactive state, so deactivating one role would require deleting the row.
- `submit_public_report` rejects the approved shared site token.
- `withBusinessContext()` does not check subscription status or staff role. That remains correct for row-level security, and the API must add those checks.
- There is no entitlement service and no `NotificationType` seed.
- One Prisma client cannot serve `app_api`, `app_worker`, and `app_public_report` together.

The sections below are the original candidate review. Where they say a question is open, the decision record overrides them.

Reviewed on 5 December 2026 against Data Dictionary Version 10 (November 2026), Business Proposal Version 7 (December 2026), and Candidate User Stories V1.0.

Version 10 is the controlling source where it explicitly overrides earlier wording. Proposal Version 7 is the business-facing companion and says the same thing. Candidate stories are a backlog draft, not an approved scope list.

## Documents and repository files reviewed

Sources:

- Entity Data Model and Data Dictionary, Version 10, especially sections 1–3, 13–29.
- Business Proposal, Version 7, sections 1–15.
- Candidate User Stories V1.0, identifiers AUTH-001 through SYS-009.

Repository:

- `package.json`, `pnpm-workspace.yaml`, `apps/README.md`
- `packages/database/prisma/schema.prisma`
- `packages/database/prisma/migrations/20261130100000_rls_infrastructure/migration.sql`
- `packages/database/prisma/migrations/20261205140000_business_schema/migration.sql`
- `packages/database/prisma/rls/business-policies.sql`
- `packages/database/prisma/rls/protect-audit-event.sql`
- `packages/database/prisma/rls/submit-public-report.sql`
- `packages/database/src/client.ts`
- `packages/database/src/business-context.ts`
- `packages/database/src/index.ts`
- `packages/database/prisma.config.ts`
- `infrastructure/postgres/scripts/provision-roles.sql`
- `infrastructure/postgres/scripts/provision-roles.ps1`
- `infrastructure/postgres/scripts/test-roles.ps1`
- `infrastructure/postgres/scripts/test-rls.ps1`
- `docs/DATABASE_SECURITY.md`
- `docs/DATABASE_RLS.md`
- `docs/DATABASE_IMPLEMENTATION.md`
- `docs/DEVELOPMENT_PROGRESS.md`

There is no `apps/backend`, `apps/frontend`, or `apps/worker`. There are no Cursor rule files in the repository. There is no subscription-feature catalog, no platform-administrator table, and no seed data.

The operational database `cleaning_platform` has both migrations applied and roles provisioned. Public schema tables exist for the Prisma models, including `Business`, `User`, `Subscription`, and `AuditEvent`. Row-level security is enabled and forced on the business tables. `submit_public_report` exists. The tables were empty at the last inspection. That database state is foundation, not application functionality.

## Summary of findings

The database foundation matches the six-role design and the Release 1 entity list. The application has not started. `getPrismaClient()` reads one `DATABASE_URL` per process. Nothing in the repository sets that variable for an API, a worker, or public reports.

The candidate backlog is larger than the approved product. It includes cleaning tasks, leave, staff availability, attendance breaks, attendance corrections, stock and dispatch, equipment maintenance scheduling, non-staff site accounts, announcements, and a platform feature-flag console. Version 10 and Proposal Version 7 either omit those workflows or explicitly place them outside Release 1.

The approved product is narrower: one account per email, membership through `UserRole`, business onboarding separate from staff invitation, site shift schedules, server-recorded attendance, a business supply catalogue and request approval, equipment with a permanent QR identity and a pending/done fault, versioned site inspections, token-scoped public reports, participant-set messaging, plan-gated notifications, and one `Subscription` per business.

Several candidate stories are still the right work, but only after the product owner settles onboarding order, Stripe status values, site QR identity sharing, and whether a platform administrator exists in Release 1.

## What is implemented, and what is only specified

| Area | In the repository now | Not implemented |
| --- | --- | --- |
| PostgreSQL 17 local database, six roles, grants | Yes | Azure deployment |
| Prisma models for the Release 1 entities | Yes, and migrated | Seed data, partial unique indexes, check constraints, immutability triggers |
| RLS on `businessId` / `app.business_id` | Yes, including `submit_public_report` | `app.user_id` and `app.role` settings; application permission checks |
| Runtime client | One client, one `DATABASE_URL` | API, worker, public-report, and reporting processes |
| Authentication, invitations, billing, files, messaging, worker, PWA | Schema only | All application behaviour |
| Feature entitlements | Plan enum and notification rules in the documents | No feature table and no enforcement code |
| Platform administration | A sentence in Version 10 section 27.4 | No administrator identity and no safe cross-tenant read path |

`docs/DATABASE_IMPLEMENTATION.md` still says the business tables are not created. That statement is out of date. `docs/DEVELOPMENT_PROGRESS.md` is also behind the 5 December 2026 business-schema migration. `docs/DATABASE_RLS.md` correctly says the helper migration does not itself create the business tables; those tables were created later by `20261205140000_business_schema`.

## Conflicting requirements

1. Site QR identity. Data Dictionary section 6.1 describes one row per physical copy, while section 6.1 also says copies may share one identity and that `tokenHash` is unique per identity. The 6 December correction makes one `QRLabel` row the logical identity. Printed copies are not rows. The schema still only indexes `tokenHash`. `EquipmentQRLabel.tokenHash` is already unique. The amendment is in `DATABASE_MIGRATION_REVIEW.md`.

2. QR replacement states. Section 13 still lists `IN_PROGRESS`, `PENDING_CONFIRMATION`, and `COMPLETED`. Section 26 removes those states. The schema follows section 26: `PENDING`, `CONFIRMED`, `CANCELLED`.

3. Who invites a supervisor. Section 13 says only a business owner creates supervisor and receptionist accounts. Section 3.4, section 16, and Proposal Version 7 say a receptionist may invite a supervisor or a cleaner and may not invite a receptionist or an owner. The later invitation rules are the ones encoded in `InvitationRole`.

4. Tenant session settings. Section 27.4 shows `set_config` for `app.business_id`, `app.user_id`, and `app.role`. `withBusinessContext()` sets only `app.business_id`. Policies do not read a user id or a staff role. Staff permissions are not enforced by row-level security.

5. Candidate stories against approved scope. The conflicts are listed under unsupported stories. The important explicit removals are attendance correction, automatic checkout, stock and dispatch, and repair scheduling.

6. Subscription “feature controls”. The documents specify two channel rules: the notification centre, and PWA push. They do not specify a feature catalog, tenant overrides, or prices. The candidate administration stories assume that catalog exists.

7. Platform administration. Version 10 says platform administration is separate and audited. It also says runtime roles are not superusers and row-level security fails closed without a business context. Those two statements are not yet joined to a concrete administrator model.

## Missing requirements

These are gaps in the candidate backlog, not new product ideas. The behaviour is already described in Version 10 or Proposal Version 7.

- Equipment QR reprint with the same permanent token, audited, without a site-label replacement record.
- Receptionist read of approved supply requests only.
- Hiding a conversation for one participant at `historyHiddenAt`.
- Search of visible message text.
- Default `NotificationPreference` rows when a `UserRole` is created.
- Application shells and separate database pools for `app_api`, `app_worker`, `app_public_report`, and `app_reporting`.
- The Version 10 constraints Prisma did not emit: one open attendance per cleaner, one active inspection template per site, one conversation initiator, unique `lower(email)`, composite foreign keys still noted as Stage 4, and the check constraints in section 27.5.
- A narrowly scoped claim path for platform `OutboxEvent` rows whose `businessId` is null. Current policies hide those rows from every business context.

No business requirement was added for generic SaaS administration, marketing pages, or payroll.

## Unsupported candidate stories

Removed from the proposed backlog because the sources do not support them:

- EMP-011 staff availability, EMP-012 leave request, EMP-013 leave approval.
- SITE-008 and SITE-009 non-staff site accounts. Public reporters have no user account.
- SCH-004, SCH-005, SCH-007, SCH-008, SCH-009, and SCH-013 generic cleaning tasks. The scheduling entities are `ShiftSchedule` and `SiteAssignment`.
- ATT-003 and ATT-004 breaks. Attendance is only `CHECKED_IN` or `CHECKED_OUT`.
- ATT-008 and ATT-009 attendance corrections. Proposal Version 7 section 2 removes manual timestamp correction.
- EQP-005 assigning equipment to an employee.
- EQP-007 and EQP-008 maintenance scheduling and overdue maintenance. Repair coordination stays outside the system. Completion is `EquipmentFault` set to `DONE`.
- SUP-004 and SUP-007 through SUP-011 stock receipt, dispatch, delivery confirmation, inventory movements, low stock, and consumption. Proposal Version 7 section 3 stops at approval.
- MSG-003 changing conversation participants. Version 10 forbids adding participants to an existing conversation.
- MSG-011 announcements. There is no announcement entity.
- RPT-005 cleaning performance. No performance measure is defined.
- RPT-007 supply consumption. That depends on the excluded inventory workflow.

## Duplicate and overlapping stories

Merged so the backlog does not specify the same outcome twice:

- BUS-002 into BUS-001. Owner role and owner profile are created in the same transaction as the business.
- SCH-003 into SCH-002. A shift’s days and effective dates are the recurrence. The system does not generate task rows.
- SCH-011 into SITE-006 and SITE-007. Reassignment is ending one `SiteAssignment` and creating another.
- PUB-011 into PUB-010. Dismissal is a status change with a required reason. Reopen is not a defined status.
- EQP-004 into EQP-001. A site is required when equipment is registered. Later movement is EQP-010.
- QLT-005 into QLT-004. Conducting an inspection includes writing the item results.
- RPT-004, RPT-006, RPT-008, and RPT-009 into RPT-001 and RPT-002. Those are panels on the owner and supervisor views, not separate report products.
- ADM-008 into SYS-009. Health is an operational check, not a tenant-administration screen.

## Data model discrepancies

| Gap | Kind | Effect |
| --- | --- | --- |
| Partial unique index for one open `Attendance` | Missing constraint | Two open attendances can be stored until TEC-001 |
| One active `InspectionTemplate` per site | Missing constraint | Two active versions can be stored |
| One `ConversationParticipant.isInitiator` | Missing constraint | Two initiators can be stored |
| Unique index on `lower(User.email)` | Missing constraint | `User.email` is unique only as stored, not case-insensitively |
| Composite foreign key from `QRReplacement.newQRLabelId` and `PublicReport.qrLabelId` to the same site | Missing constraint | Application must check until TEC-001 |
| `EquipmentFault` tenant consistency trigger | Missing constraint | A fault can point at an equipment row and a site that do not match |
| Check constraints from section 27.5, including quantities and date order | Missing constraint | Invalid quantities and date ranges are not rejected by the database |
| Attendance timestamp immutability after checkout | Missing trigger | Grants do not stop an update of `checkedInAt` |
| Password reset and email verification token storage | Missing entity | `AccountToken` was deliberately not added. AUTH-007 needs an approved replacement |
| Invoice, payment method, feature, and plan-price tables | Missing entity | Not required if Stripe hosts invoices and plans stay an enum |
| Platform administrator | Missing entity and missing security policy | ADM stories cannot be built as written |
| `OutboxEvent` claim when `businessId` is null | Missing function | Platform jobs are invisible under current RLS |
| `NotificationType` rows | Missing seed | No event catalog exists in the database |
| `Subscription.status`, `businessAccessLevel`, `supervisorStatus`, `employmentStatus` | Missing closed set | Stored as strings because Version 10 did not list the values |
| Public report photo before a business id is known | Missing application flow | The blob path in section 27.2 includes `businessId`, and the public login cannot read the business |

`AuditEvent` update and delete are already revoked from the runtime roles. That part of append-only behaviour is present.

## Security and architectural concerns

Staff roles and database logins are different. Business Owner, Supervisor, Receptionist, and Cleaner are `UserRole` values. They use `app_api`. The worker uses `app_worker`. Anonymous reports use `app_public_report` and `submit_public_report` only. Reporting, when built, uses `app_reporting` and remains select-only. `app_migrator` is for Prisma migrations. The Docker bootstrap superuser bypasses row-level security and must not be an application login.

`verifiedBusinessId()` checks that the value is a non-nil UUID. It does not check `UserRole`. The API must do that check before setting context. Row-level security then limits rows to that business. It does not apply site assignment, approved-only reception, or participant membership. Those rules belong in the application, with the existing policies as a second line.

A platform administrator who connected as `app_api` would see no rows unless a business context was set, and then would see only that business. Connecting as the bootstrap superuser would ignore row-level security. Neither path is acceptable. Cross-tenant administration is not safe on the current six roles until a reviewed, audited function is designed. The proposed backlog defers every platform-admin story for that reason. No seventh database role is proposed.

`owner_token_lookup` lets `app_owner` select every `Site` and `QRLabel` so `submit_public_report` can resolve a token before the business id is known. Runtime logins are not on that policy. `app_migrator` therefore can read those two tables without a business context. That exception is already documented and should stay limited to those tables.

`User` and `AuthSession` have no business policy. Login can run without a business context. A global `User.accountStatus` of `SUSPENDED` or `DISABLED` would lock the person out of every business. That is a different action from ending one `UserRole`. The backlog keeps them separate and does not let one business owner disable the global account.

Public submission must not accept a client-supplied business id. The existing function resolves the site from the token hash. Direct insert by `app_public_report` still fails row-level security.

Stripe, email, blob storage, and Service Bus cannot join a PostgreSQL transaction. The approved pattern is already in Version 10 section 19: write business rows, `AuditEvent`, and `OutboxEvent` in one transaction, then publish and deliver after commit. Webhook handlers must be idempotent. External delivery is at least once, not exactly once.

## Questions requiring a decision

The decisions that change sequencing or security are Q-001, Q-002, Q-004, Q-006, Q-010, Q-011, Q-012, and Q-018. They are written out in `OPEN_REQUIREMENTS_QUESTIONS.md`. Stories that can be built on the current schema without those answers are identified in `DEVELOPMENT_ROADMAP.md`.

## Count of the review

185 candidate stories were reviewed. Each original story has one disposition.

| Disposition | Count | What it means |
| --- | --- | --- |
| Retained without modification | 63 | Same identifier and the same outcome |
| Modified in place | 65 | Same identifier, narrower or corrected outcome |
| Merged into another story | 11 | Identifier retired; the surviving story remains |
| Split | 1 | ADM-009 stays for tenant audit; ADM-010 is the deferred platform-wide remainder |
| Removed | 28 | Not in the proposed backlog |
| Deferred | 17 | Kept in the backlog, not scheduled for the first releases |

63 + 65 + 11 + 1 + 28 + 17 = 185.

The proposed backlog contains the 63 retained stories, the 65 modified stories, the 17 deferred stories, the split survivor ADM-009, the split child ADM-010, and 8 newly proposed stories. Merged and removed identifiers are not separate backlog items.

146 remaining original items + ADM-010 + 8 new stories = 155 proposed stories.

The 8 new stories are TEC-001, TEC-002, TEC-003, EQP-012, SUP-012, MSG-013, MSG-014, and NTF-009. They are included because Version 10 or the repository architecture already requires them and the candidate list missed them. They still need inclusion confirmed.

The twenty original questions were open when this section was written. Q-001 through Q-028 are now resolved in `OPEN_REQUIREMENTS_QUESTIONS.md`. The Version 10 amendments for the logical QRLabel are in `DATABASE_MIGRATION_REVIEW.md` and do not replace the source dictionary.
