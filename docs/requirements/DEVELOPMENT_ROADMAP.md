# Development roadmap (proposed)

Status: proposed. This is not an instruction to start implementation. Stories are defined in `REFINED_USER_STORIES.md`.

## Minimum viable product

Release 1, as written in Proposal Version 7 section 11 and Data Dictionary Version 10 section 27, is one operational database and the workflows that record and route work. Payroll, purchasing, stock, delivery, repair scheduling, emergency dispatch, physical archiving, and a platform-administration console are outside it.

The proposed MVP is every P0 story and every P1 story that is not deferred. P1 billing, site QR printing, and notification seeding stay inside the MVP but cannot start until the named question is answered.

P2 is important after the first usable tenant. P3 is the deferred set and is not MVP.

## Post-MVP

- Subscription upgrade, downgrade, reactivation, and Stripe-hosted invoices, after Q-002.
- Push notifications on the Professional plan, after the in-app centre works.
- Equipment label reprint (EQP-012) and message search (MSG-014).
- Password-reset token storage if Q-013 Option A is approved later.
- Everything marked deferred: ownership transfer, in-place role change, global suspension, public-reporter email, exports, platform administration, and self-serve privacy deletion.

## Technical prerequisites

These are P0 and sit under every later slice.

- TEC-003: API, worker, and PWA shells in the existing monorepo. No feature screens in that slice.
- TEC-002: separate pools. The API process uses `app_api`. The worker process uses `app_worker`. A public-report pool uses `app_public_report` and calls `submit_public_report` only. Reporting, when a slice needs it, uses `app_reporting`. `DIRECT_DATABASE_URL` stays on `app_migrator`.
- SEC-001, SEC-002, SEC-004: membership is checked before `verifiedBusinessId()`. Business context is transaction-local. Staff role checks stay in the API.
- AUTH-004, AUTH-005, AUTH-006, AUTH-009, AUTH-012: one shared `AuthSession`, short-lived access token, HttpOnly refresh cookie, logout revokes that session.
- TEC-001 before attendance, inspections, or messaging are considered done: the missing partial unique indexes, checks, and composite foreign keys. This is a reviewed migration, not part of this planning pass.
- SYS-001, SYS-002, SYS-004 before any story that sends mail, push, or a thumbnail: transactional outbox, worker, and `ProcessedEvent` idempotency.

Local infrastructure that Version 10 names and this repository does not yet have: Azurite, a Service Bus emulator, and blob settings. Those are environment prerequisites for file and notification slices, not new business scope.

## Phases and epics

### Phase 0 — Application foundation

Epics: TEC, AUTH session stories, SEC-001 through SEC-005, SYS-009.

No business row is required. `User` and `AuthSession` have no business row-level security, so login can be tested with a single inserted user.

### Phase 1 — First tenant

Epics: BUS-001, BUS-003, BUS-004, BUS-005, SUB once Q-001 and Q-002 are answered, SEC-002 on the new business.

Blocked until Q-001. The database transaction is user, business, owner role, and owner profile. Stripe Checkout and the webhook are after commit.

### Phase 2 — People and places

Epics: EMP invitations and profiles, SITE-001 through SITE-007, SCH shift schedules.

Depends on Phase 1. Does not require QR token sharing to be decided.

### Phase 3 — Presence and public entry

Epics: TEC-001 attendance constraint, SITE-010, SITE-011, ATT, PUB.

SITE-010, SITE-011, public scan, and QR-based inspection depend on Q-004. Check-out and attendance history can be built once a check-in path exists. PUB-003 also depends on Q-020.

### Phase 4 — Daily operations

Epics: SUP catalogue and requests, EQP registration and faults, QLT inspections.

Depends on Phase 2, and inspections that start from a QR scan depend on Phase 3. A supervisor can still be given an inspection only after Q-004 if the scan rule is kept.

### Phase 5 — Communication

Epics: MSG, NTF, the attendance reminder in NTF-006, SYS-001 through SYS-006.

Depends on Phase 1 for membership and on Q-017 for the notification catalog. Messaging itself does not depend on the catalog; message delivery notifications do.

### Phase 6 — Visibility

Epics: RPT-001, RPT-002, RPT-003, ADM-009 for the owner’s own audit rows, SUB-006 and SUB-014.

Dashboards read the records created in earlier phases. They are not a reason to start with reporting.

### Not phased for Release 1

Deferred ADM stories, SEC-007 through SEC-010, BUS-006, EMP-008, EMP-010, ATT-011, RPT-010, PUB-012, and physical archive. SYS-007 and SYS-008 are operator procedures for Azure backups, not product screens.

## Suggested vertical slices

Each slice is one delivery across the database package, API, worker, and PWA only where that slice needs them. A slice is finished when its permission checks, tenant context, and failure cases are tested. It is not finished when the table already exists.

| Increment | Stories | Depends on | Do not include yet |
| --- | --- | --- | --- |
| 0. Shell and session | TEC-002, TEC-003, AUTH-004, AUTH-005, AUTH-006, AUTH-009, AUTH-012, SEC-001, SEC-002, SEC-004, SYS-009 | Nothing in the product backlog | Registration, Stripe, business creation |
| 1. Owner opens a business | BUS-001, BUS-003, BUS-004, SUB-002, SUB-003, SUB-004, SUB-005, SUB-014, SUB-016 | Increment 0, Q-001, Q-002 | Second business, feature flags |
| 2. Invite one cleaner | EMP-003, EMP-004, EMP-005, EMP-006, NTF-009 | Increment 1, Q-005 accepted | Role editing, reception |
| 3. Site, shift, assignment | SITE-001, SITE-002, SITE-003, SITE-005, SCH-001, SCH-002, SITE-006, SITE-007 | Increment 2 | QR printing |
| 4. Check in and check out | TEC-001 attendance constraint, ATT-001, ATT-002, ATT-005, ATT-006, ATT-007, ATT-010 | Increment 3, Q-004 for the scan | Breaks, corrections, export |
| 5. Public report, text only | PUB-001, PUB-002, PUB-004, PUB-005, PUB-006, PUB-007, PUB-008, PUB-009, PUB-010 | Increment 3, Q-004 | Photo upload until Q-020 |
| 6. Supplies | SUP-001, SUP-002, SUP-003, SUP-005, SUP-006, SUP-012 | Increment 3 | Stock and dispatch |
| 7. Equipment faults | EQP-001, EQP-002, EQP-003, EQP-006, EQP-009, EQP-011 | Increment 3 | Maintenance scheduling, reprint |
| 8. Inspections | QLT-001, QLT-002, QLT-003, QLT-004, QLT-007, QLT-008, QLT-009, QLT-010 | Increment 3, Q-004 | Editing a completed inspection |
| 9. Messages | MSG-001, MSG-002, MSG-004, MSG-006, MSG-007, MSG-008, MSG-009, MSG-010, MSG-013, SYS-001, SYS-002, SYS-004 | Increment 1 | Search, announcements |
| 10. Notifications and home screens | NTF-001, NTF-002, NTF-003, NTF-005, NTF-006, RPT-001, RPT-002, RPT-003, ADM-009 | Increments 4–9, Q-017, Q-011 | Platform admin, exports |

Slices 2 through 10 are the MVP body. Slices 0 and 1 are the gate. Later P1 stories that are not in a slice above, such as the remaining invitation roles, business deactivation, and subscription cancellation, follow the same epic once the first slice of that epic is accepted.

## Story dependencies that cross epics

- No tenant write is valid until SEC-002 and TEC-002 exist.
- BUS-001 includes the owner `UserRole` and `BusinessOwnerProfile`. EMP invitations require that owner.
- `Subscription` is one row per business and is written after Stripe confirms. It is not inside the Stripe HTTP call.
- SITE-006 requires SCH-001. ATT-001 requires SITE-006 and an active `QRLabel`.
- PUB-004 is the existing `submit_public_report` function. The public pool must not use the API client.
- SUP-006 writes the request, the `AuditEvent`, and the `OutboxEvent` in one transaction. Notification rows are created by the worker after commit.
- QLT-004 stores the template version that was active at the visit. QLT-002 must not edit that version in place.
- MSG-004 commits the message and the outbox row before any WebSocket event.
- NTF-007 reads the business plan. Basic has contextual alerts only. Push exists only on Professional.
- Dashboards do not create a second read model in Release 1. They query the operational tables with the caller’s business context. A later reporting process may use `app_reporting` for the same queries.

## Major implementation risks

- Starting BUS-001 before Q-001 produces an onboarding flow that payment webhooks cannot safely join.
- Printing QR labels before Q-004 makes physical labels that cannot be replaced under a known rule.
- Building platform-admin screens on `app_api` will look empty because row-level security fails closed. Building them on the bootstrap superuser would bypass isolation.
- Treating `withBusinessContext()` as an authorisation check. It only selects the tenant. A missing `UserRole` check is a cross-tenant bug inside the right database role.
- Skipping TEC-001 and then discovering two open attendances or two active inspection templates in production.
- Calling Stripe, email, or blob storage inside the database transaction. A timeout would roll back the business action after the external side had succeeded, or the reverse.
- Sharing one Prisma client across the API and the public-report endpoint. The public login would then be able to attempt staff queries, and the staff login would be the wrong principal for anonymous writes.
- Implementing candidate stories that were removed here, especially attendance correction and stock movements. The tables for those workflows do not exist, and the proposal removed them on purpose.
- Trusting `docs/DATABASE_IMPLEMENTATION.md` for the current migration state. The business tables are already migrated. The missing pieces are the constraints listed as TEC-001, not the base tables.

## Recommended first increment

Increment 0 only: the API, worker, and PWA shells, separate database pools, and a staff session with login, logout, refresh, password change, and session revocation.

That increment does not need a business, a subscription, or an answer to Q-001. It proves the six-role runtime split without opening tenant data.

Do not start Increment 1 until Q-001 and Q-002 are answered.
