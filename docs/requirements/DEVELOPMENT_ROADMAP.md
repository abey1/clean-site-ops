# Development roadmap (proposed)

Status: updated through Q-028. This is not an instruction to start implementation. The applied migration is `20261206193000_account_token_and_integrity`. The remaining photograph index is described in `DATABASE_MIGRATION_REVIEW.md` and is not created yet.

## Release 1 and later

144 stories are Release 1. 18 are deferred. Deferred means not scheduled now: ownership transfer, global account suspension, platform administration, reporter email, message attachments, self-serve privacy actions, file export, and automated personal-data deletion. Export is the Release 2 candidate. The privacy policy, retention policy, and operator privacy procedure are Release 1 launch requirements (PRV-001 through PRV-004), not deferred deletion.

Operational access requires `Subscription.status = active`. Owners can still open profile and billing when it is not active. There is no grace period.

## Technical prerequisites

- TEC-003 and TEC-002 before any feature: API, worker, and PWA shells, with separate pools for `app_api`, `app_worker`, and `app_public_report`.
- DB-01, `AccountToken`, before verification and password reset are coded. It is the first migration.
- Case-insensitive email uniqueness and the subscription status check before owner registration. Those are separate from DB-01.
- DB-02, `UserRole.deactivatedAt`, before EMP-009. Role checks must use it on every request, including an unexpired access token. Restoring a role uses a new invitation.
- TEC-001 constraints with the feature that needs each one. Email uniqueness is the exception and comes before Increment 1.
- SUB-014, the entitlement service, before any tenant screen is treated as finished. Release 1 configures only the notification centre and push.
- SYS-001, SYS-002, and SYS-004 before mail, push, thumbnails, or Stripe retries.
- TEC-004 before production configuration is trusted. Development Stripe keys and price ids must not be the production values.
- PRV-001, PRV-002, and PRV-004 before production launch. They are not part of the first slice. PRV-003 stays required before production, and the owner has postponed it. It is not current work.
- Q-025 and Q-026 are answered. SEC-011 and SYS-006 are no longer blocked. Version 10's WebP thumbnail stays.

Stripe, email, and blob calls stay outside database transactions.

## Phases

### Phase 0 — Account access without a lone registration

Stories: TEC-002, TEC-003, TEC-004, AUTH-004, AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009, AUTH-012, AUTH-013, SYS-009.

Shells, pools, startup checks, sign-in, refresh, logout, password change, and forgot-password reset for a person who already has an active business membership. This phase must not insert a User by itself. Verification and reset wait for DB-01. A password that matches, when every role is inactive, stops with the Q-027 message and does not open the platform. Invitation links still work without that sign-in.

### Phase 1 — Owner registration and subscription

Stories: SUB-001, AUTH-001, AUTH-002, AUTH-003, BUS-001, SUB-002, SUB-003, SUB-004, SUB-005, SUB-009, SUB-014, SUB-016, SEC-001, SEC-002.

One transaction creates the User, business, owner role, owner profile, and incomplete subscription. Email verification is sent after that commit. Checkout and webhooks stay outside the transaction. Abandoned checkout resumes the same records. The owner can verify email and open billing before the subscription is active. The monthly prices are 200, 599, and 1059 AUD before GST. The email uniqueness index and the subscription status check are migrated before this phase is coded.

### Phase 2 — People, sites, and shifts

Stories: EMP-001 through EMP-007, EMP-009, SITE-001 through SITE-007, SCH-001, SCH-002, SCH-006, SCH-010, SCH-012, BUS-005.

The owner may add a role or deactivate the current role before inviting a different one. Restoring a deactivated role sends a new invitation (EMP-010). Acceptance clears `deactivatedAt` on the existing row. QR registration is not in this phase.

### Phase 3 — Shared site QR, attendance, and public reports

Stories: SITE-010, SITE-011, the `submit_public_report` change, ATT-001, ATT-002, ATT-005, ATT-006, ATT-007, ATT-010, PUB-001, PUB-002, PUB-004, PUB-005, PUB-006, PUB-007, PUB-008, PUB-009, PUB-010.

One site has one logical QR identity. Printed copies are not separate rows. `submit_public_report` already accepts one ACTIVE token and does not need a new body. Public photographs use the signed token from Q-028. Cleanup uses the Q-026 durations.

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
| 0. Foundations | Shells, pools, startup checks, sign-in, logout, refresh, password change, and forgot-password reset for an account that already has an active membership | TEC-002, TEC-003, TEC-004, AUTH-004, AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009, AUTH-012, AUTH-013, SYS-009 | First migration is DB-01 before verification or reset. Do not insert a User. Q-027 rejects sign-in when no role is active. |
| 1. Register an owner | See plans, create the user and the business together, verify email, pay or resume checkout, and use only billing until the webhook sets `active` | SUB-001, AUTH-001, AUTH-002, AUTH-003, BUS-001, SUB-002, SUB-003, SUB-004, SUB-005, SUB-014, SUB-016, SEC-001 | Migrate case-insensitive email uniqueness and the subscription status check first. No new table for the transaction. |
| 2. Invite a cleaner | Owner invites a new cleaner role, the person accepts, and the owner can deactivate a role. Restoring it sends a new invitation | EMP-003, EMP-004, EMP-005, EMP-006, EMP-009, EMP-010 | Migrate `UserRole.deactivatedAt` first. |
| 3. Site and shift | Create a site, a weekly shift, and a cleaner assignment | SITE-001, SCH-001, SCH-002, SITE-006 | Increment 2 |
| 4. Attendance and a text public report | Check in and out. A visitor submits a report with no photo | SITE-010, SITE-011, ATT-001, ATT-002, PUB-002, PUB-004, PUB-005 | The QR indexes are already migrated. Photographs are a later slice. |
| 5. Supplies through reception | Cleaner requests, supervisor approves, receptionist sees only approved rows | SUP-001, SUP-005, SUP-006, SUP-012 | Increment 3 |

Later slices follow Phases 4 to 6. Each slice includes its API, the screen that uses it, the permission checks, and tests. A slice is not done when the table already exists.

Negative tests belong in every tenant slice: a cleaner cannot approve a supply request, a receptionist cannot read a pending request, and a user cannot use a deactivated role or an inactive subscription even though `app_api` has table permission.

## Dependencies that changed with the decisions

- Owner registration is BUS-001. Email verification follows that commit. A User is not saved first.
- Password reset is in the same authentication phase, not a later release.
- The business transaction writes `Subscription` with status `incomplete`.
- Stripe customer and Checkout happen after that commit and are retried without new rows.
- EMP-008 invites a role the person does not currently hold as an active row. EMP-010 invites restoration of a deactivated row. Acceptance in EMP-004 clears `deactivatedAt` or inserts the first row. Both depend on EMP-009 for the column.
- SITE-010 waits on the unique token and one-active-label indexes. PUB-004 does not wait on a function rewrite.
- PUB-003 allows one, two, or three photographs. It waits on the count trigger, which is approved and not migrated. The signed token is application code and is not stored. Messages stay text. One QR replacement may be pending.
- SUB-014 is required for login selection and for every operational route.

## Risks

- Coding verification or reset before the `AccountToken` migration is approved will tempt someone to store a raw token on `User`.
- Treating two printed copies as two `QRLabel` rows will violate the one-active index and the unique token.
- Deleting a `UserRole` to deactivate it will block the invitation that must reactivate that same row.
- Clearing `deactivatedAt` without an invitation will bypass the approved restoration path.
- Treating the Checkout success URL as payment confirmation will activate a business that has not paid.
- Sharing one database login between the API and the public form will give the public path the staff grants, or the staff path the public login.

## Production launch checklist

These items stay on the roadmap even though automated deletion is deferred:

- PRV-001 Australian privacy assessment, including APP 11, with a legal review. A small-business exemption is not assumed.
- PRV-002 published privacy policy, plus collection notices on registration and the public report form.
- PRV-003 approved internal retention policy. Version 10 archive ages are not that policy.
- PRV-004 operator procedure for privacy requests, without a cross-tenant application login.
- Separate production Stripe keys and price ids. Test keys are rejected when `APP_ENV` is production.
- Private blob container and managed identity. No production storage account key.
- Stripe Tax head office and a confirmed GST registration before tax is collected.

## Recommended first slice

Increment 0 is infrastructure and sign-in for an existing active membership. It does not register a user. The first migration is DB-01, `AccountToken`, and it is required before verification or password reset. Shells and health checks can start before that migration. Do not start Increment 1 in the same step. Increment 1 needs two further migrations before registration code: case-insensitive email uniqueness, and the subscription status check. It does not need a new table for the registration transaction.

Do not add another migration until implementation of the anonymous-photo index is explicitly requested. Q-028 does not block text public reports.
