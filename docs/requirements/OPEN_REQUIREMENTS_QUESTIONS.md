# Open requirements questions (proposed)

Status: proposed. These questions are not decided. Story identifiers refer to `REFINED_USER_STORIES.md`.

## Q-001 — When is a business created relative to Stripe checkout?

- Stories: AUTH-001, BUS-001, BUS-003, SUB-002, SUB-003, SUB-004, SUB-005
- Uncertainty: Proposal Version 7 section 13 says the owner onboarding sequence, pricing, and the billing state machine are not prescribed. The database can create `User`, `Business`, `UserRole`, and `BusinessOwnerProfile` in one transaction. Stripe cannot be part of that transaction.
- Option A: Create the user, business, owner role, and owner profile first. Start Stripe Checkout with the business id in the metadata. Leave `Subscription.status` incomplete until the webhook marks it active.
- Option B: Take payment first and create the business only after Stripe reports success.
- Option C: Allow a business with no Stripe subscription until prices exist.
- Option A advantage: the business id is stable before Checkout, and a failed payment does not leave a paid Stripe customer without a tenant. Disadvantage: an unpaid business row exists and must be blocked by SUB-014.
- Option B advantage: no unpaid tenant. Disadvantage: the webhook must create the tenant later, so a retry can create duplicates unless the handler is idempotent on the Stripe customer.
- Option C advantage: onboarding can be built before billing. Disadvantage: it contradicts the proposal statement that the owner establishes the business through subscription, and it needs a later cut-off rule.
- Recommendation: Option A. It matches the rule that a PostgreSQL transaction cannot include Stripe, and it gives the webhook a business id to attach to.
- If this waits: do not start BUS-001 or any subscription story. Authentication for an existing user can still be built.

## Q-002 — Which subscription statuses and prices are in Release 1?

- Stories: SUB-001, SUB-005, SUB-007, SUB-008, SUB-010, SUB-011, SUB-012, SUB-013, SUB-014
- Uncertainty: `Subscription.plan` is `BASIC`, `BUSINESS`, or `PROFESSIONAL`. `Subscription.status` is an unconstrained string. No prices are stored.
- Option A: Use a short status list aligned with Stripe: `incomplete`, `active`, `past_due`, `canceled`, `unpaid`. Prices live in Stripe, not in PostgreSQL.
- Option B: Wait for a full billing state machine and a local price catalog before any subscription code.
- Option A advantage: entitlements can key off `active` and `past_due` without a new table. Disadvantage: less common Stripe statuses must be mapped deliberately.
- Option B advantage: avoids a wrong mapping. Disadvantage: blocks every paid feature.
- Recommendation: Option A, with the prices supplied by the owner before Checkout is shown. Do not add a price table unless Option B is chosen.
- If this waits: SUB-014 cannot know when to restrict a business. Operational stories can still be built behind a temporary development login.

## Q-003 — Is operational email in Release 1?

- Stories: NTF-007, EMP-001, EMP-002, EMP-003, AUTH-003, AUTH-007
- Uncertainty: Version 10 section 14 says email, push, and SMS need confirmation. Proposal Version 7 says not to assume operational email. Invitation mail is a separate account message.
- Option A: Send only account mail: invitation, activation, and password reset. Operational notifications are in-app, plus push on the Professional plan. No SMS.
- Option B: Also send operational email for supply, fault, inspection, public report, and message events.
- Option A advantage: matches the written caution and avoids a provider decision. Disadvantage: reception and supervisors must open the app to see events.
- Option B advantage: matches some candidate notification stories. Disadvantage: no template, sender, or failure policy is approved, and email is personal data.
- Recommendation: Option A for Release 1. Record invitation `emailSentAt` when the provider accepts the account email.
- If this waits: build in-app notifications only, and leave the email flag off.

## Q-004 — Do physical copies of a site QR share one token?

- Stories: SITE-010, SITE-011, PUB-001, PUB-004, QLT-003
- Uncertainty: Data Dictionary section 2 says copies share one site identity. Section 27.6 says to confirm that during implementation. `QRLabel.tokenHash` is not unique.
- Option A: One `tokenHash` for the site, shared by every active physical copy. Replacement retires that identity and issues one new identity.
- Option B: Each `QRLabel` row has its own `tokenHash`. Copies are separate labels.
- Option C: Leave the column non-unique and do not print or replace labels until A or B is chosen.
- Option A advantage: a replacement has one old token and one new token. Disadvantage: a single leaked token represents every copy.
- Option B advantage: one damaged copy can be retired without reprinting the others. Disadvantage: the section 2 relationship sketch is wrong and replacement must name a specific label, which the current replacement flow can already do.
- Option C advantage: does not lock in a wrong rule. Disadvantage: public scan and inspection scan stay blocked.
- Recommendation: Option C until you choose. The schema already matches C. Do not add a unique index in the meantime.
- If this waits: staff setup can create sites without QR labels. Public reports and QR inspections wait.

## Q-005 — Confirm multiple businesses and multiple roles on one user

- Stories: BUS-005, EMP-004, NTF-005, NTF-009
- Uncertainty: Version 10 proposes this and the schema already allows many `UserRole` rows. The candidate story BUS-005 still said “if supported”.
- Option A: Accept the schema. The session stores the active business and the active role. A person joining another business gets another `UserRole` on the same `User` when the email matches.
- Option B: One user, one business, one role.
- Option A advantage: invitations for an existing email already work, and preferences are already scoped by business. Disadvantage: the interface must ask which business and role are active.
- Option B advantage: a simpler session. Disadvantage: it requires a schema change and rejects an existing Version 10 rule.
- Recommendation: Option A. It is already the data model.
- If this waits: BUS-005 should not be shown, but the data model should not be rewritten on an assumption.

## Q-006 — Who may suspend a global user account?

- Stories: AUTH-011, EMP-009
- Uncertainty: `User.accountStatus` is global. Ending a job in one business is not the same action. No platform administrator exists.
- Option A: Release 1 does not suspend the global account. A business ends that membership through EMP-009. `SUSPENDED` stays unused.
- Option B: A business owner may set the global account to `SUSPENDED`, which locks every business.
- Option C: Only a future platform operator may suspend a global account.
- Option A advantage: one tenant cannot lock a person out of another tenant. Disadvantage: a compromised account cannot be frozen globally.
- Option B advantage: a local response to abuse. Disadvantage: it crosses the tenant boundary.
- Option C advantage: the action is audited outside the tenant. Disadvantage: it depends on Q-010.
- Recommendation: Option A for Release 1.
- If this waits: leave AUTH-011 deferred and implement only membership deactivation.

## Q-007 — Can an employee’s role be changed in place?

- Stories: EMP-008, EMP-010
- Uncertainty: Version 10 defines invitation into a role. It does not define editing `UserRole.role` or reversing deactivation.
- Option A: End the membership and send a new invitation for the new role. Reactivation is a new invitation.
- Option B: An owner changes the role on the existing `UserRole` and replaces the profile row.
- Option A advantage: the invitation audit trail stays the source of role changes. Disadvantage: the person must accept again.
- Option B advantage: fewer steps. Disadvantage: profile fields and permissions change without an acceptance record.
- Recommendation: Option A.
- If this waits: EMP-008 and EMP-010 stay deferred. Invitations and deactivation can still be built.

## Q-008 — Can ownership be transferred or shared?

- Stories: BUS-006
- Uncertainty: A business owner cannot invite another owner. Each business has its own onboarding. No transfer fields exist.
- Option A: No transfer and no second owner in Release 1.
- Option B: Add an audited transfer that creates a second `BUSINESS_OWNER` and retires the first.
- Option A advantage: matches the current invitation rule. Disadvantage: a departing owner has no in-product handover.
- Option B advantage: solves that handover. Disadvantage: it is a new business rule, with billing-contact consequences.
- Recommendation: Option A.
- If this waits: BUS-006 stays deferred. No schema change is required.

## Q-009 — What does closing a business mean?

- Stories: BUS-007, SUB-012, SEC-008, SEC-010
- Uncertainty: `Business.status` is `ACTIVE` or `INACTIVE`. Foreign keys are `ON DELETE RESTRICT`. The proposal says to deactivate rather than delete.
- Option A: The owner sets the business `INACTIVE` and cancels the subscription. Rows stay. Staff lose access. There is no export and no delete.
- Option B: Deactivate, then build an export, then delete after a retention period.
- Option A advantage: it fits the current keys and the retain-history rule. Disadvantage: personal data remains until a later policy.
- Option B advantage: it answers a closure request more completely. Disadvantage: deletion fights the foreign keys and is not specified.
- Recommendation: Option A for Release 1.
- If this waits: do not add a delete-business action. An inactive status can wait with this question.

## Q-010 — Is there a platform administrator in Release 1?

- Stories: ADM-001, ADM-002, ADM-003, ADM-004, ADM-005, ADM-006, ADM-007, ADM-010
- Uncertainty: Version 10 mentions platform administration. The six database roles cannot read across businesses without bypassing row-level security. The bootstrap superuser does bypass it and must not become the administrator login.
- Option A: No in-product platform administrator. Use the Azure portal and the Stripe Dashboard for operator work.
- Option B: Add a reviewed function for a named operator action, still without a seventh login.
- Option C: Add a seventh PostgreSQL role that can read all tenants.
- Option A advantage: preserves the six-role rule and avoids a standing cross-tenant login. Disadvantage: there is no in-app list of businesses.
- Option B advantage: a specific action can be audited. Disadvantage: every action needs its own review, and the actor still needs an identity.
- Option C advantage: ordinary queries can see every tenant. Disadvantage: it breaks the isolation model the database was built around.
- Recommendation: Option A. Do not add a role or a function in this planning pass.
- If this waits: the ADM stories stay deferred. Tenant features do not depend on them.

## Q-011 — Are entitlements only the notification channel rules?

- Stories: SUB-014, ADM-004, ADM-005, NTF-002, NTF-007
- Uncertainty: The only written plan differences are the notification centre and PWA push. Candidate stories also assume a feature catalog and per-tenant overrides. No such tables exist.
- Option A: Enforce only those channel rules in the API. Plans remain the `SubscriptionPlan` enum.
- Option B: Add feature and override tables before operational work.
- Option A advantage: it implements the rule that is actually written. Disadvantage: a later feature gate needs a new design.
- Option B advantage: more flexible. Disadvantage: it invents a product that is not in Version 10.
- Recommendation: Option A.
- If this waits: do not pretend a screen is plan-gated unless it is the notification centre or push.

## Q-012 — What personal-data and retention actions exist in Release 1?

- Stories: SEC-007, SEC-008, SEC-009, SEC-010
- Uncertainty: Version 10 says retention and deletion are not final, historical rows are retained, and physical archive is not Release 1.
- Option A: No self-serve export or deletion. Deactivate access and keep rows. Azure backups are the restore path.
- Option B: Define export and deletion now, including what happens to audit rows and messages.
- Option A advantage: it matches “deactivate rather than delete” and the restricted foreign keys. Disadvantage: it does not by itself satisfy a later privacy request.
- Option B advantage: the policy exists before user data accumulates. Disadvantage: the dictionary does not yet give the legal retention periods.
- Recommendation: Option A, and treat a real privacy request as an operator procedure until a policy is approved.
- If this waits: SEC-007 through SEC-010 stay deferred. Do not add delete-my-account.

## Q-013 — Where are password-reset and verification tokens stored?

- Stories: AUTH-002, AUTH-003, AUTH-007, AUTH-008
- Uncertainty: Version 10 requires hashed one-time tokens for invitations. Invitations have `Invitation.tokenHash`. Password reset and a standalone email verification message have no table. `AccountToken` was reviewed and not added.
- Option A: Approve a later migration for a hashed, expiring, single-use account token, separate from `Invitation`.
- Option B: No self-serve reset in Release 1. Only invitation activation sets a password. A signed-in user may still change a known password.
- Option A advantage: lost passwords can be recovered without an administrator. Disadvantage: it is a schema change and needs its own review.
- Option B advantage: no new table. Disadvantage: a user who forgets a password is stuck.
- Recommendation: Option B for the first increment, and Option A before real users depend on the system. AUTH-009 does not need the new table.
- If this waits: do not build reset screens, and do not store raw tokens in `User` or in logs.

## Q-014 — Does the platform email a public reporter when a report is resolved?

- Stories: PUB-012
- Uncertainty: Reporter email is optional. Operational email is unconfirmed. The public login cannot read staff data or historical reports.
- Option A: Do not contact the reporter. Status is visible only to staff.
- Option B: If `reporterEmail` is present, send one resolution message from the worker.
- Option A advantage: no extra personal-data flow and no implied emergency service. Disadvantage: the reporter gets no outcome.
- Option B advantage: closes the loop. Disadvantage: it needs Q-003 and a rule for wrong or hostile addresses.
- Recommendation: Option A.
- If this waits: PUB-012 stays deferred. Staff workflow does not depend on it.

## Q-015 — Which approved supply requests can reception see?

- Stories: SUP-012
- Uncertainty: Version 10’s proposed default is all approved requests in the business, with an optional office scope that is not modelled.
- Option A: Any receptionist in the business sees every `APPROVED` request. Pending requests stay hidden.
- Option B: Add a location scope before building the screen.
- Option A advantage: it matches the written default and needs no new column. Disadvantage: a multi-office company shares one queue.
- Option B advantage: closer to a depot model. Disadvantage: `receptionLocation` is only a profile note, not a request scope.
- Recommendation: Option A.
- If this waits: SUP-012 can still be specified as Option A. Change it only if you reject the default.

## Q-016 — Where does invoice history live?

- Stories: SUB-015
- Uncertainty: There is no invoice table. Card data must not be stored.
- Option A: Link the owner to the Stripe Customer Portal. Store only the Stripe customer and subscription ids already on `Subscription`.
- Option B: Persist invoice snapshots in PostgreSQL.
- Option A advantage: Stripe remains the billing record and no card data approaches the database. Disadvantage: the product has no offline invoice archive.
- Option B advantage: a local report is possible. Disadvantage: a new entity and a webhook mapping that Version 10 did not define.
- Recommendation: Option A.
- If this waits: hide invoice history. Checkout can still be discussed under Q-001.

## Q-017 — Which notification types exist, and which are required?

- Stories: NTF-001, NTF-005, NTF-006, NTF-009
- Uncertainty: `NotificationType` exists and has no rows. Required types cannot be disabled. The proposal names events but not the required or optional split.
- Option A: Approve this set, all optional except the two marked required: supply submitted, supply decided, equipment fault reported, equipment fault completed, inspection response submitted, public report received (required alert), attendance checkout reminder (required alert), message received.
- Option B: You supply a different list before any notification code.
- Option A advantage: it covers the events the proposal names and keeps Basic-plan alerts for the two time-sensitive cases. Disadvantage: the required or optional split is a proposal, not a quoted rule.
- Option B advantage: the catalog is yours. Disadvantage: NTF-001 cannot be seeded.
- Recommendation: Option A as the starting catalog, changed wherever you mark a type required or dropped.
- If this waits: contextual screens can still show current records. Persisted notifications wait.

## Q-018 — Should row-level security also receive the user and the staff role?

- Stories: SEC-001, SEC-002, SEC-003
- Uncertainty: Version 10 section 27.4 sets `app.user_id` and `app.role` as well as `app.business_id`. The built helper and policies use only `app.business_id`.
- Option A: Keep business-only row-level security. The API checks the staff role, site assignment, and participant membership.
- Option B: Also set the user and role, and add database policies for those checks.
- Option A advantage: it matches the code and tests already built, and it keeps staff rules in one application layer. Disadvantage: a bug in the API can use `app_api` inside the right business more broadly than the staff role allows. Row-level security still stops cross-business reads.
- Option B advantage: closer to the section 27.4 example. Disadvantage: it rewrites policies before any feature exists, and the example policy still only compares `businessId`.
- Recommendation: Option A. Treat the extra settings as unused unless a later security review requires them.
- If this waits: no migration is required. Application stories must still perform the permission checks.

## Q-019 — Are exports in Release 1?

- Stories: ATT-011, RPT-010
- Uncertainty: Dashboards are specified. File export is not.
- Option A: On-screen views only.
- Option B: CSV export for attendance and the owner dashboard.
- Option A advantage: no extra personal-data file to protect. Disadvantage: payroll remains entirely outside, which is already the intent, but so does any spreadsheet.
- Option B advantage: owners can take data out. Disadvantage: export scope, columns, and authorisation are undefined.
- Recommendation: Option A.
- If this waits: both stories stay deferred.

## Q-020 — How does a public photo upload learn the business id?

- Stories: PUB-003, SEC-006
- Uncertainty: Blob keys in section 27.2 start with `businesses/{businessId}/...`. The public login must not receive a general read of `Site` or `Business`. `submit_public_report` resolves the token inside the database.
- Option A: Submit the report text first through `submit_public_report`. A second restricted function then accepts a photo only for that new report id and token.
- Option B: A restricted function returns the business id and site name for a token, and the browser uploads before the report exists.
- Option A advantage: the public client never receives a tenant id to reuse, and an abandoned form creates no blob. Disadvantage: the photo is a follow-up step, so a failed upload leaves a report without a photo.
- Option B advantage: one form submission. Disadvantage: the browser learns the business id, and unused uploads need the orphan cleanup already described in section 27.2.
- Recommendation: Option A.
- If this waits: PUB-002 can be text-only. PUB-003 waits.
