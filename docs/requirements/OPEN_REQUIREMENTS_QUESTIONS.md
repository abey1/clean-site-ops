# Requirements questions

Status: Q-001 through Q-031 are resolved at the level stated below. There is no open question. Resolved items are recorded so the decision is not lost.

## Resolved decisions

### Q-001 — Business creation relative to Stripe Checkout

- Approved: Option A, corrected on 6 December 2026. A completed registration does not leave a User without a business membership.
- Refinement: the owner transaction creates User, Business, owner UserRole, BusinessOwnerProfile, and an incomplete Subscription together. Email verification follows that commit. Checkout stays outside it. A rollback leaves no User. An employee joins only by invitation, creating the User and role together when the account is new, or reusing the User when it already exists. Public reporters are not users. Keep the User and business if checkout is abandoned, and do not create a second set of rows. The success page does not activate the subscription. Deactivating every role later does not delete the User. That person cannot sign in. The message is Q-027.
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

- Approved: Option A, corrected on 6 December 2026. A QRLabel is the logical identity for the whole site. Printed copies at the entrance, kitchen, and reception are the same record and are not tracked separately. A site has at most one ACTIVE QRLabel. `tokenHash` is globally unique, and a retired hash is not reused. Replacement still follows Version 10 section 6.2: PENDING, then CONFIRMED or CANCELLED, in the transaction described in `DATABASE_MIGRATION_REVIEW.md`. Equipment QR identities stay one permanent token per equipment item and do not use that workflow.
- Stories: SITE-010, SITE-011, ATT-001, PUB-001, PUB-004, QLT-003.
- Release: Release 1.
- Implementation still required: a unique `tokenHash` and a partial unique index of one ACTIVE QRLabel per site. `submit_public_report` already requires one ACTIVE row and does not need a new body for this correction. `labelNumber` and `locationDescription` are not dropped in that migration.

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

- Approved: modified Option A, corrected again on 6 December 2026. A new role uses an invitation. The owner may leave the current role active and invite an additional role, or deactivate the current role before inviting a different one. The old row is not overwritten. Restoring a deactivated role also requires a new invitation. Acceptance clears `deactivatedAt` on the existing row and does not insert a duplicate. The earlier note that the owner clears the timestamp directly is withdrawn.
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
- Remaining dependency: none for the lifetimes. Those are Q-022. The AccountToken migration is proposed in `DATABASE_MIGRATION_REVIEW.md` and is not approved to run.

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
- Remaining dependency: none. The upload binding is Q-028, Option C.

### Q-021 — What are the Stripe prices?

- Approved on 6 December 2026. BASIC is 200 AUD per month, BUSINESS is 599 AUD per month, and PROFESSIONAL is 1059 AUD per month. The amounts are the price before GST. Stripe price ids stay in environment configuration, not in PostgreSQL. Usage-based bandwidth billing is not part of this integration.
- Stories: SUB-001, SUB-002, SUB-003, SUB-007, SUB-008, SUB-013.
- Release: Release 1.
- Implementation: the three products and prices exist in the Stripe sandbox. `@cleaning-platform/billing` reads the price ids from the environment.
- Remaining dependency: a head office and a confirmed GST registration before Stripe Tax collects anything. The owner confirmed on 6 December 2026 that the current work stays in the Stripe sandbox. Development and production must use different Stripe keys and price ids. `APP_ENV=production` rejects a test key. `APP_ENV=development` rejects a live key. No live registration is created in this step.

### Q-022 — How long do account tokens live?

- Approved on 6 December 2026. All lifetimes are whole seconds in environment configuration, read when the token is issued and stored as `expiresAt`. A later change does not rewrite existing rows.
- Invitation: `INVITATION_LIFETIME_SECONDS=604800` (seven days). This matches Version 10 and stays on the Invitation row.
- Email verification: `EMAIL_VERIFICATION_LIFETIME_SECONDS=86400` (24 hours).
- Password reset: `PASSWORD_RESET_LIFETIME_SECONDS=3600` (one hour). Forgot Password stays in Release 1.
- Tokens are random, stored as hashes, bound to one user and one purpose, and single-use. Replacement revokes the previous unused token of that purpose. Concurrent issue or consume must not leave two live tokens or consume one token twice. Raw tokens are absent from logs and audit records. Reset responses do not reveal whether the email exists. Issuance, resend, and reset requests are rate-limited. A successful reset revokes the current AuthSession.
- Stories: AUTH-002, AUTH-003, AUTH-007, AUTH-008, AUTH-013.
- Release: Release 1.
- Implementation still required: the AccountToken migration, which is specified and not created.
- Remaining dependency: none for the lifetimes. DB-01 is approved and is the first migration when implementation is explicitly requested. Application shells do not wait for that migration.

### Q-023 — What attachment limits apply?

- Approved on 6 December 2026 at the business-requirements level.
- Release 1 photograph formats are JPEG, PNG, and WebP. They live in TypeScript, not in environment variables. Another format is a reviewed security change. The backend checks file bytes. The browser's extension and MIME type are not enough.
- `ATTACHMENT_MAX_BYTES=5242880` (5 MiB). The photograph count of 1 was later replaced by Q-029. Staff faults and inspections use the same types and per-file size. Message attachments are Q-030.
- The PWA prepares photographs before upload: aspect ratio, orientation, no enlargement, and removal of GPS and other unnecessary EXIF data. Preparation failure does not upload the untouched camera file. The backend still validates. Version 10's WebP thumbnail stays. The worker does not recompress the stored original as routine work.
- The public form is still one submission: resolve the token, create the report, authorise that report's upload, upload the prepared file, then validate and finalise. A failed upload retries without a second report.
- The container is private. Production uses managed identity. The browser never receives storage credentials or other server secrets.
- Stories: PUB-003, SEC-006, SEC-011, EQP-006, QLT-006, QLT-008.
- Release: Release 1.
- Remaining dependency: none. Q-025 and Q-026 are resolved.

### Q-024 — What retention periods apply to personal data?

- Approved on 6 December 2026 at release scope. Automated personal-data deletion and self-serve account deletion stay deferred. That is not approval to keep personal information indefinitely.
- Before production: assess the Privacy Act 1988 (Cth) and the Australian Privacy Principles, using Office of the Australian Information Commissioner guidance. Do not assume a small-business exemption. APP 11 is a design requirement regardless. Publish a privacy policy and collection notices on registration and the public report form. Approve an internal retention policy. Write an operator procedure for access, correction, and any deletion or de-identification the policy allows, without cross-tenant browsing.
- Deactivating one business role does not delete the global User while another membership remains. No destructive cascade of operational history is approved.
- Version 10 periods that stay: published outbox events initially 30 days, and processed identifiers at least 90 days. Section 28 archive ages are illustrative and are not adopted as retention periods. No other legal period is invented.
- Expired tokens, pending uploads, and orphan blobs may be cleaned up once their approved technical rule exists. That housekeeping is not SEC-010.
- Stories: PRV-001, PRV-002, PRV-003, PRV-004. SEC-007 through SEC-010 stay deferred.
- Release: the privacy stories are production-launch requirements inside Release 1. Automated deletion is not.
- Remaining dependency: none for the current build. The owner postponed PRV-003. The periods still need a legal review before production, not before development of the operational features.

### Q-025 — What client-side image processing numbers should be used?

- Approved on 6 December 2026. Longest side 1920 pixels. Output WebP at quality 80 percent, then one retry at 70 percent if the file still exceeds 5 MiB. Do not enlarge. Keep aspect ratio. Correct orientation. Remove GPS and other unnecessary EXIF data. A failed preparation or a second file that is still too large does not upload the camera original. Low-memory devices decode at a reduced size where the browser supports it. The backend rejects a decoded image above 24 megapixels. The stored object is the prepared photograph. The worker still writes thumbnail.webp and does not recompress that stored original.
- Environment: `IMAGE_OUTPUT_MAX_EDGE_PX`, `IMAGE_OUTPUT_WEBP_QUALITY_PERCENT`, `IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT`, `IMAGE_MAX_DECODED_PIXELS`. The PWA may receive the first three and the 5 MiB limit. It does not receive secrets.
- Stories: SEC-011, SEC-006, PUB-003.
- Release: Release 1.
- Remaining dependency: none.

### Q-026 — How long do upload authorisations and pending blobs live?

- Approved on 6 December 2026. Upload authorisation 600 seconds. Download authorisation 300 seconds. Pending upload 86400 seconds. Orphan grace 86400 seconds. An expired authorisation cannot be reused. Cleanup does not remove an AVAILABLE attachment or a pending upload still inside its window. The job is safe to retry. Published outbox events remain 30 days and processed identifiers at least 90 days. This housekeeping is not personal-data deletion.
- Environment: `UPLOAD_AUTHORISATION_SECONDS`, `DOWNLOAD_AUTHORISATION_SECONDS`, `PENDING_UPLOAD_SECONDS`, `ORPHAN_BLOB_GRACE_SECONDS`.
- Stories: SYS-006, SEC-006.
- Release: Release 1.
- Remaining dependency: none.

### Q-027 — What may a user do when every business role is inactive?

- Approved on 6 December 2026. After the password check succeeds, sign-in stops when the user has no UserRole with `deactivatedAt` null. The screen says: "You currently have no active business membership. Please contact a business administrator to receive an employee invitation before accessing the platform." The User row is kept. An active role in another business can still be selected. Invitation acceptance does not require this sign-in. Subscription rules and the owner billing exception are unchanged.
- Stories: AUTH-004, AUTH-012, EMP-009, EMP-004.
- Release: Release 1.
- Remaining dependency: none.

### Q-028 — How is a public photograph bound to the report its creator just submitted?

- Approved on 6 December 2026 as Option C. No new table and no new column.
- After `submit_public_report` commits, the backend signs a token for that report only. The signature covers the report id, the business id taken from that report, the purpose `PUBLIC_REPORT_PHOTO`, and an expiry 600 seconds later. The token is not stored. The signing secret is `UPLOAD_TOKEN_SIGNING_KEY`, read only by the server. The PWA receives the token, not the secret.
- The site QR token does not authorise an upload. The backend checks the signature, purpose, and expiry before it calls the restricted database function. A claim that does not match the report is rejected. The function still takes the business from the report, not from the caller.
- The upload SAS names that one attachment and expires at or before the signed token. It does not outlive the 600-second window.
- Each photograph has its own signed token and its own attachment row. A retry reuses that row. A replay after the attachment is AVAILABLE cannot overwrite it. An expired token is rejected before the function runs. The maximum of three photographs is Q-029, which replaces the earlier one-photograph unique index.
- Stories: PUB-003, PUB-009, EQP-006, QLT-006, QLT-008, SEC-006, TEC-004.
- Release: Release 1.
- Remaining dependency: none for the rule. The count check is not migrated yet. Options A and B are not used.

### Q-029 — How many photographs may one record have?

- Approved on 6 December 2026. Every photograph set has a maximum of three. A person may upload one, two, or three, and may upload none when the photograph is optional. The parent record is saved first. Each photograph is then authorised with its own signed token. This applies to the anonymous public report, a cleaner's completion photographs, an equipment fault, an inspection, and a cleaner's inspection response. Inspection before-photos and after-photos share one maximum of three on that inspection. A business logo stays a single optional image and is not part of this set.
- Environment: `PHOTO_MAX_ATTACHMENTS=3`. It replaces `PUBLIC_REPORT_MAX_ATTACHMENTS=1`.
- Enforcement: the upload function locks the parent and counts non-deleted photographs of that purpose. A fourth insert is rejected. The same count is backed by a database trigger so another code path cannot exceed it. There is no new column. A unique index on the parent id cannot express a maximum of three, so the earlier one-row index is withdrawn.
- Stories: PUB-003, PUB-009, EQP-006, QLT-006, QLT-008, SEC-006, TEC-004.
- Release: Release 1.
- Remaining dependency: the trigger is approved and is not migrated yet.

### Q-030 — Are message attachments in the current release?

- Approved on 6 December 2026. Messages are text only. MSG-005 is deferred. No photograph and no other file is attached to a message until a later decision.
- Stories: MSG-005, MSG-004.
- Release: deferred.
- Remaining dependency: none for the current build.

### Q-031 — How many site QR replacements may be open?

- Approved on 6 December 2026. A site may have one PENDING QR replacement. Another cannot be started until that replacement is cancelled or confirmed. The partial unique index is on `QRReplacement (siteId)` where `replacementStatus` is PENDING. It is not migrated yet.
- Stories: SITE-011.
- Release: Release 1.
- Remaining dependency: the index is approved and is not migrated yet.
