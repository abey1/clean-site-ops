# Requirements questions

Status: Q-001 through Q-021 are resolved. Q-022 through Q-024 are not. Resolved items are recorded so the decision is not lost. They are not open.

## Resolved decisions

### Q-001 — Business creation relative to Stripe Checkout

- Approved: Option A, with the 13-step onboarding sequence in the decision.
- Refinement: keep the user and business if checkout is abandoned or payment fails, and resume checkout without creating a second business, Stripe customer, or subscription. The success page does not activate the subscription.
- Stories: AUTH-001, AUTH-002, BUS-001, BUS-003, SUB-001, SUB-002, SUB-003, SUB-004, SUB-005, SUB-013, SUB-016.
- Release: Release 1.
- Implementation still required: application flow and idempotent webhooks. The tables already exist.
- Remaining dependency: none. The monthly prices are recorded under Q-021.

### Q-002 — Subscription statuses and prices

- Approved: Option A. Statuses are `incomplete`, `active`, `past_due`, `canceled`, and `unpaid`. Prices stay in Stripe. Plans stay BASIC, BUSINESS, and PROFESSIONAL.
- Refinement: operational access requires `active`. There is no grace period. An unknown Stripe status is stored as `incomplete` and is not treated as active.
- Stories: SUB-001, SUB-004, SUB-005, SUB-007, SUB-008, SUB-010, SUB-011, SUB-012, SUB-013, SUB-014, SUB-016, AUTH-004, SEC-001.
- Release: Release 1.
- Implementation still required: webhook mapping and the entitlement check.
- Remaining dependency: none. The amounts are recorded under Q-021.

### Q-003 — Operational email

- Approved: Option A. Account mail only: invitation, activation, email verification, and password reset. No operational email and no SMS. Push follows the Professional plan. Set `Invitation.emailSentAt` when the provider accepts the invitation.
- Stories: AUTH-003, AUTH-007, EMP-001, EMP-002, EMP-003, NTF-007, PUB-012.
- Release: Release 1 for account mail. Operational email is out.
- Implementation still required: the account-mail sender. No schema change beyond AccountToken.

### Q-004 — Physical copies of site QR codes

- Approved: Option A. Active physical copies of one site share one token. Replacement creates one new shared identity. The old identity stays active until the supervisor confirms that every registered copy has been replaced. Confirmation is atomic. Equipment QR identities stay one permanent token per equipment item.
- Stories: SITE-010, SITE-011, ATT-001, PUB-001, PUB-004, QLT-003.
- Release: Release 1.
- Implementation still required: a constraint that one active token maps to one site, and a change to `submit_public_report`, which today rejects more than one matching label row.

### Q-005 — Multiple businesses and multiple roles

- Approved: Option A. Many `UserRole` rows. The session holds the active business and active role. An invitation reuses the user when the verified email matches. Switching rechecks membership, role, and subscription.
- Stories: BUS-005, EMP-004, AUTH-004.
- Release: Release 1.
- Implementation still required: session selection. The `UserRole` table already allows the rows.

### Q-006 — Role deactivation and subscription eligibility

- Approved: modified Option A. An owner deactivates one other person's role in that business only. Other roles and other businesses are untouched. Owners cannot suspend a global account. Employees of an inactive subscription see: "Your business subscription is currently inactive. Please contact your business owner to restore access." Another active business remains available. Owners keep account, profile, and billing access. The same checks run on every protected request, not only at login.
- Stories: AUTH-004, AUTH-011, AUTH-012, EMP-009, BUS-005, BUS-007, SEC-001, SUB-011, SUB-014.
- Release: Release 1. AUTH-011 is deferred because no actor may suspend the global account.
- Implementation still required: `UserRole.deactivatedAt`, and the request checks. Login currently has no application code.

### Q-007 — Employee role changes and reactivation

- Approved: modified Option A, corrected on 6 December 2026. A new role still uses an invitation. The owner chooses replace or add, and both paths invite only a role the person does not already hold. The old `UserRole` row is not overwritten. Once that row exists, the owner deactivates it by setting `UserRole.deactivatedAt` and activates it again by clearing that column. Reactivation does not send another invitation.
- Stories: EMP-008, EMP-009, EMP-010, EMP-004.
- Release: Release 1. These two stories are no longer deferred.
- Implementation still required: the inactive-state column and the invitation branches.

### Q-008 — Business ownership transfer

- Approved: Option A. No transfer and no second owner in Release 1.
- Stories: BUS-006.
- Release: deferred.
- Implementation: none in Release 1.

### Q-009 — Business closure

- Approved: Option A. Deactivate the business and cancel the subscription. Keep the rows. No deletion and no self-serve export. Staff lose operational access.
- Refinement: the business update commits even if Stripe is down. An outbox job retries cancellation. Webhook confirmation is what sets `Subscription.status` to `canceled`.
- Stories: BUS-007, SUB-012.
- Release: Release 1.
- Implementation still required: the outbox retry. `Business.status` already has `INACTIVE`.

### Q-010 — Platform administrator

- Approved: Option A. No in-product administrator, no seventh database role, and no use of the bootstrap superuser as an application login. Azure and Stripe remain the operator tools.
- Stories: ADM-001, ADM-002, ADM-003, ADM-004, ADM-005, ADM-006, ADM-007, ADM-010.
- Release: deferred.
- Implementation: none in Release 1.

### Q-011 — Subscription feature entitlements

- Approved: Option A. One TypeScript entitlement service. It separates status validation, plan configuration, entitlement evaluation, and backend enforcement. Release 1 configures only the notification centre and push. No feature tables. Frontend checks are not the control.
- Stories: SUB-014, NTF-002, NTF-005, NTF-007, SEC-001.
- Release: Release 1.
- Implementation still required: the service. No migration.

### Q-012 — Personal data and retention

- Approved: Option A. No self-serve export or deletion. Deactivate access and keep history. Privacy requests are an operator procedure until a policy exists. This is not permission to retain personal data without a later policy.
- Stories: SEC-007, SEC-008, SEC-009, SEC-010.
- Release: deferred.
- Remaining dependency: Q-024, which does not block Release 1.

### Q-013 — Password reset and verification tokens

- Approved: Option A. This replaces the earlier suggestion to defer reset. Release 1 includes verification, resend, forgot password, reset, token invalidation, and session revocation.
- Stories: AUTH-002, AUTH-003, AUTH-007, AUTH-008, AUTH-013. AUTH-009 remains the signed-in password change and does not need a token.
- Release: Release 1 authentication phase.
- Implementation still required: the `AccountToken` migration, which is documented and not created. Raw tokens must not be stored or logged. Reset responses must not reveal whether an email exists.
- Remaining dependency: Q-022 for the lifetimes.

### Q-014 — Public reporter resolution email

- Approved: Option A. No email to reporters. Staff see the status. Reporters have no accounts.
- Stories: PUB-012.
- Release: deferred.
- Implementation: none.

### Q-015 — Reception supply request visibility

- Approved: Option A. Every receptionist sees every approved request in the business. Unapproved requests stay hidden. No office filter.
- Stories: SUP-012.
- Release: Release 1.
- Implementation still required: the application query. The tables exist.

### Q-016 — Invoice history

- Approved: Option A. Stripe Customer Portal for invoices, billing details, and payment methods. The Stripe Customer belongs to the Business. Only that business's owner can open the portal.
- Stories: SUB-009, SUB-015.
- Release: Release 1 for the portal entry. Invoice storage is out.
- Implementation still required: the portal session. No invoice table.

### Q-017 — Notification types

- Approved: Option A. The eight types and required or optional split are listed in `REQUIREMENTS_REVIEW.md`. Required alerts cannot be disabled. Plan channel rules still apply. No operational email.
- Stories: NTF-001, NTF-002, NTF-005, NTF-006, NTF-009.
- Release: Release 1.
- Implementation still required: seed data, not created in this task.

### Q-018 — Row-Level Security context

- Approved: Option A. Database isolation stays on `businessId`. The API enforces membership, role, site assignment, participant membership, subscription, and entitlements. No user or staff-role policies in Release 1.
- Stories: SEC-001, SEC-002, SEC-003.
- Release: Release 1.
- Implementation still required: negative tests where `app_api` could write a row the staff role must not touch.
- Schema change: none.

### Q-019 — Report exports

- Approved: Option A for Release 1. On-screen views only. Exports are Release 2 candidates.
- Stories: ATT-011, RPT-010.
- Release: deferred to Release 2.
- Implementation: none in Release 1.

### Q-020 — Public report photo uploads

- Approved: Option A, with one form for the reporter and two backend steps. The token is the only tenant input. Create the report, then authorise an upload for that report id. A failed upload does not duplicate the report. The retry is allowed.
- Stories: PUB-003, SEC-006, PUB-002, PUB-004.
- Release: Release 1.
- Implementation still required: the second restricted function, short-lived blob authorisation, type and size checks, and orphan cleanup. `app_public_report` does not gain general reads.
- Remaining dependency: Q-023 for the numeric limits.

### Q-021 — What are the Stripe prices?

- Approved on 6 December 2026. BASIC is 200 AUD per month, BUSINESS is 599 AUD per month, and PROFESSIONAL is 1059 AUD per month. The amounts are the price before GST. Stripe price ids stay in environment configuration, not in PostgreSQL. Usage-based bandwidth billing is not part of this integration.
- Stories: SUB-001, SUB-002, SUB-003, SUB-007, SUB-008, SUB-013.
- Release: Release 1.
- Implementation: the three products and prices exist in the Stripe sandbox. `@cleaning-platform/billing` reads the price ids from the environment.
- Remaining dependency: a head office and a confirmed GST registration before Stripe Tax collects anything. Q-022 through Q-024 are unrelated.

## Open questions

### Q-022 — How long do account tokens live?

- Stories: AUTH-002, AUTH-003, AUTH-007, AUTH-008, AUTH-013.
- Uncertainty: the mechanism is approved. The lifetimes are not. Invitation expiry is already seven days and is not part of this question.
- Options: choose the lifetimes now, or block token implementation until they are chosen.
- Recommendation: email verification expires after 24 hours. Password reset expires after 1 hour. A resend invalidates the previous unused token of that purpose.
- If this waits: the authentication slice can build login and logout, and should not invent a lifetime in code.

### Q-023 — What attachment limits apply?

- Stories: PUB-003, SEC-006, and the staff photo stories that use the same pipeline.
- Uncertainty: Version 10 requires type and size checks and does not give the numbers.
- Options: set the limits before the upload slice, or ship uploads without a stated maximum.
- Recommendation: JPEG, PNG, and WebP only; one public-report photo; 5 MB original; reject other types. Staff inspections and faults can use the same type and size rules, with a later decision if they need more files.
- If this waits: text-only public reports can still be built. Photo upload should wait.

### Q-024 — What retention periods apply to personal data?

- Stories: SEC-007, SEC-008, SEC-009, SEC-010.
- Uncertainty: Release 1 keeps operational history and does not delete it. A formal privacy policy is still absent.
- Options: approve periods later, or pull deletion into Release 1.
- Recommendation: leave the deferred stories deferred. Do not treat Q-012 as a permanent retention approval.
- If this waits: Release 1 is unchanged. A real privacy request is handled outside the product.
