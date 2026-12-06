# Development roadmap (proposed)

Status: updated from the approved decisions Q-001 through Q-020. This is not an instruction to start implementation.

## Release 1 and later

139 stories are Release 1. 17 are deferred. Deferred means not scheduled now: ownership transfer, global account suspension, platform administration, reporter email, self-serve privacy actions, and file export. Export is the Release 2 candidate. The others stay deferred until a new decision.

Operational access requires `Subscription.status = active`. Owners can still open profile and billing when it is not active. There is no grace period.

## Technical prerequisites

- TEC-003 and TEC-002 before any feature: API, worker, and PWA shells, with separate pools for `app_api`, `app_worker`, and `app_public_report`.
- An approved `AccountToken` migration before verification and password reset are coded. The shape is in `REQUIREMENTS_REVIEW.md`. It is not part of this documentation task.
- An approved `UserRole.deactivatedAt` migration before EMP-009. Role checks must use it on every request.
- TEC-001 before attendance or inspections are called done: one open attendance, one active inspection template, one conversation initiator, case-insensitive email, and the other missing constraints.
- SUB-014, the entitlement service, before any tenant screen is treated as finished. Release 1 configures only the notification centre and push.
- SYS-001, SYS-002, and SYS-004 before mail, push, thumbnails, or Stripe retries.

Stripe, email, and blob calls stay outside database transactions.

## Phases

### Phase 0 — Account access

Stories: TEC-002, TEC-003, AUTH-001, AUTH-002, AUTH-003, AUTH-004, AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009, AUTH-012, AUTH-013, SYS-009.

A person can register, verify email, sign in, refresh, log out, change a known password, and reset a forgotten password. Login does not yet need a business. Q-022 should be answered before the token lifetimes are coded.

### Phase 1 — Business and subscription

Stories: SUB-001, BUS-001, SUB-002, SUB-003, SUB-004, SUB-005, SUB-009, SUB-014, SUB-016, SEC-001, SEC-002.

The verified owner submits business details. One transaction creates the business, owner role, owner profile, and an `incomplete` subscription. Checkout and webhooks come after commit. Abandoned checkout resumes the same records. The monthly prices are 200, 599, and 1059 AUD before GST. Their Stripe price ids are environment configuration.

### Phase 2 — People, sites, and shifts

Stories: EMP-001 through EMP-007, EMP-009, SITE-001 through SITE-007, SCH-001, SCH-002, SCH-006, SCH-010, SCH-012, BUS-005.

Invitations are for a role the person does not already hold. Deactivation and reactivation of an existing role are owner actions on `UserRole.deactivatedAt` (EMP-009 and EMP-010) and do not send another invitation. QR printing is not in this phase.

### Phase 3 — Shared site QR, attendance, and public reports

Stories: SITE-010, SITE-011, the `submit_public_report` change, ATT-001, ATT-002, ATT-005, ATT-006, ATT-007, ATT-010, PUB-001, PUB-002, PUB-004, PUB-005, PUB-006, PUB-007, PUB-008, PUB-009, PUB-010.

Several physical copies share one token. The current function rejects that and has to be changed before these stories are finished. PUB-003 waits on that function plus Q-023.

### Phase 4 — Daily operations

Stories: SUP-001, SUP-002, SUP-003, SUP-005, SUP-006, SUP-012, EQP-001, EQP-002, EQP-003, EQP-006, EQP-009, EQP-011, QLT-001, QLT-002, QLT-003, QLT-004, QLT-007, QLT-008, QLT-009, QLT-010.

Catalogue and approvals, equipment faults, and inspections. Inspection start uses the shared site token from Phase 3.

### Phase 5 — Messages and notifications

Stories: MSG-001, MSG-002, MSG-004, MSG-006, MSG-007, MSG-008, MSG-009, MSG-010, MSG-013, NTF-001, NTF-002, NTF-003, NTF-005, NTF-006, NTF-009, the notification seed.

The seed is the eight approved types. No operational email.

### Phase 6 — Owner visibility

Stories: RPT-001, RPT-002, RPT-003, ADM-009, BUS-004, BUS-007, SUB-006, SUB-011, SUB-012.

Dashboards read operational rows. Closing a business is deactivation plus a retried Stripe cancellation.

## First vertical slices

| Increment | What the user can do | Stories | Before coding |
| --- | --- | --- | --- |
| 0. Account | Register, verify email, sign in, log out, reset a forgotten password | TEC-002, TEC-003, AUTH-001, AUTH-002, AUTH-003, AUTH-004, AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009, AUTH-012, AUTH-013 | Approve the `AccountToken` migration. Answer Q-022. |
| 1. Open a business | See plans, create the business, pay or resume checkout, reach only billing until the webhook sets `active` | SUB-001, BUS-001, SUB-002, SUB-003, SUB-004, SUB-005, SUB-014, SUB-016, SEC-001 | Prices are set. This still waits for the authenticated API. |
| 2. Invite a cleaner | Owner invites a new cleaner role, the person accepts, and the owner can deactivate or activate that existing role without another invitation | EMP-003, EMP-004, EMP-005, EMP-006, EMP-009, EMP-010 | Approve `UserRole.deactivatedAt`. |
| 3. Site and shift | Create a site, a weekly shift, and a cleaner assignment | SITE-001, SCH-001, SCH-002, SITE-006 | Increment 2 |
| 4. Attendance and a text public report | Check in and out. A visitor submits a report with no photo | SITE-010, PUB-004 change, ATT-001, ATT-002, PUB-002, PUB-005 | Shared-token function change |
| 5. Supplies through reception | Cleaner requests, supervisor approves, receptionist sees only approved rows | SUP-001, SUP-005, SUP-006, SUP-012 | Increment 3 |

Later slices follow Phases 4 to 6. Each slice includes its API, the screen that uses it, the permission checks, and tests. A slice is not done when the table already exists.

Negative tests belong in every tenant slice: a cleaner cannot approve a supply request, a receptionist cannot read a pending request, and a user cannot use a deactivated role or an inactive subscription even though `app_api` has table permission.

## Dependencies that changed with the decisions

- Registration and email verification come before BUS-001.
- Password reset is in the same authentication phase, not a later release.
- The business transaction writes `Subscription` with status `incomplete`.
- Stripe customer and Checkout happen after that commit and are retried without new rows.
- EMP-008 is the invitation for a new role. EMP-010 is the owner clearing `UserRole.deactivatedAt` on a role the person already holds, with no new invitation. Both depend on EMP-009.
- SITE-010 no longer waits on a product decision. It waits on the function and constraint change.
- PUB-003 is after the report exists, with a scoped upload and a retry.
- SUB-014 is required for login selection and for every operational route.

## Risks

- Coding verification or reset before the `AccountToken` migration is approved will tempt someone to store a raw token on `User`.
- Leaving `submit_public_report` unchanged will reject every site that has two physical copies, which is now the approved model.
- Deleting a `UserRole` to "deactivate" it will break reactivation, because the unique key cannot be reinserted as history and the decision says to keep the row.
- Treating the Checkout success URL as payment confirmation will activate a business that has not paid.
- Sharing one database login between the API and the public form will give the public path the staff grants, or the staff path the public login.

## Recommended first slice

Increment 0 only: application shells, separate database pools, registration, email verification, login, logout, refresh, password change, and forgot-password reset.

Do not start it until the `AccountToken` migration is explicitly approved and Q-022 is answered. Do not start Increment 1 in the same step.
