# Refined user stories (proposed)

Status: proposed backlog updated with product-owner decisions Q-001 through Q-024. This is not an instruction to implement.

162 stories. AUTH-013, TEC-004, SEC-011, and PRV-001 through PRV-004 were added. Identifiers retired earlier are still not reused.

Q-001 through Q-031 are resolved at the level recorded in `OPEN_REQUIREMENTS_QUESTIONS.md`. A registered user still cannot exist without a business membership, and a user with no active membership cannot sign in. Photograph sets allow at most three photographs. The parent record is saved first, and each photograph then uses a signed upload token. Messages are text only for now.

Staff roles are Business Owner, Supervisor, Receptionist, and Cleaner. Database logins are named separately. Tenant context means `app.business_id` inside `withBusinessContext()` unless a story says otherwise.

Implementation status: **Foundation present** means the Prisma model and table exist and no application behaviour exists. **Not started** means even that foundation is absent or the work is purely application. **Blocked** means an open question in `OPEN_REQUIREMENTS_QUESTIONS.md` still changes a number or rule the story cannot be coded without. **Deferred** means the story stays visible and is not scheduled. A later migration approval is a dependency, not by itself a Blocked status, once the column shape is written down.

## AUTH — Authentication and account access

### AUTH-001 — A prospective owner registers an account

- Classification: User-facing
- Actor: Prospective owner or invited person
- Priority: P0
- Status: Foundation present
- Description: A completed registration never leaves a User with no business membership. Owner registration is the same transaction as BUS-001: User, Business, owner UserRole, BusinessOwnerProfile, and an incomplete Subscription. If that transaction rolls back, no User row remains. There is no open registration for a person who has not been invited and is not creating a business. An invited employee who has no account is created with the accepted UserRole in one transaction. An invited employee who already has an account reuses that User and gains the new role. Public reporters are not users. `User` does not gain a `businessId`. Multiple businesses and multiple roles stay on `UserRole`.
- Source: Approved Q-001, corrected 6 December 2026; V10 §3.1, §16
- Entities: User, Business, UserRole, BusinessOwnerProfile, Subscription, Invitation
- Components: API, PWA
- Database role: app_api
- Tenant context: The new business id is set in the same transaction before the business rows are inserted. The User insert is in that transaction. User itself has no business RLS.
- Dependencies: TEC-003, BUS-001, AUTH-013
- Subscription: The owner can still verify email and open billing while the subscription is incomplete. Operational screens wait for active.
- Questions: None. Q-027 is resolved. A user whose roles are all later deactivated cannot sign in. The User row stays.

### AUTH-002 — A user verifies their email address

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: A single-use hashed email-verification token sets emailVerifiedAt. The link is valid for `EMAIL_VERIFICATION_LIFETIME_SECONDS` from the moment it is issued, which is 86400 seconds (24 hours). `expiresAt` is stored on the row. A later change to that setting does not alter tokens already issued. Invitation acceptance still requires the verified email to match invitedEmail. Acceptance criteria: the raw token is never stored or logged; a second use, an expired token, a revoked token, and a token issued for password reset are rejected; concurrent verification of the same token succeeds once.
- Source: Approved Q-013, Q-022; V10 §3.1, §16.1
- Entities: User, AccountToken (required later)
- Components: API, email provider
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-001, AUTH-013. Coding waits for the approved AccountToken migration.
- Subscription: None
- Questions: None. Q-022 is resolved.

### AUTH-003 — A user requests a new email verification link

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: Resend sends another account email and invalidates the previous unused verification token for that user and purpose. Issuance is rate-limited. Concurrent resends cannot leave two unused verification tokens. This is not the staff-invitation resend in EMP-005. The new token uses the verification lifetime current at issuance.
- Source: Approved Q-013, Q-022; V10 §16.1
- Entities: User, AccountToken (required later)
- Components: API, email provider
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-002. Coding waits for the approved AccountToken migration.
- Subscription: None
- Questions: None. Q-022 is resolved.

### AUTH-004 — A user logs in and selects an eligible business role

- Classification: User-facing
- Actor: Staff user
- Priority: P0
- Status: Foundation present
- Description: The API checks the password hash, then the global account status, then each membership. A membership counts only when `UserRole.deactivatedAt` is null. If none is active, sign-in stops after the password check and the screen says: "You currently have no active business membership. Please contact a business administrator to receive an employee invitation before accessing the platform." The User row is kept. A user who still has an active role in another business can select that business. Invitation acceptance does not need this sign-in. An inactive subscription blocks employees with the message that the business owner must restore access. Owners of an inactive subscription still reach verification and billing. Concurrent logins serialize on the user and share one AuthSession.
- Source: Approved Q-005, Q-006, Q-027; V10 §27.1
- Entities: User, UserRole, Business, Subscription, AuthSession
- Components: API, PWA
- Database role: app_api
- Tenant context: No business context until the user selects an eligible membership. Billing routes for the owner use that business context.
- Dependencies: TEC-003, SUB-014
- Subscription: Operational access requires Subscription.status active.
- Questions: None. Q-005, Q-006, and Q-027 are resolved.

### AUTH-005 — A user logs out

- Classification: User-facing
- Actor: Staff user
- Priority: P0
- Status: Not started
- Description: Logout revokes the presented AuthSession. Refresh stops on every browser that shared that session. A later login uses a new session id.
- Source: V10 §27.1
- Entities: AuthSession
- Components: API, PWA
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-004
- Subscription: None
- Questions: None

### AUTH-006 — The system refreshes an authenticated session

- Classification: Automated system
- Actor: System
- Priority: P0
- Status: Not started
- Description: A valid refresh cookie extends access. The API rejects a revoked, expired, or inactive account. Access tokens stay short-lived.
- Source: V10 §27.1
- Entities: AuthSession, User
- Components: API
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-004
- Subscription: None
- Questions: None

### AUTH-007 — A user requests a password-reset link

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: Forgot Password stays in Release 1. It sends a single-use reset link when the account exists. The response is the same when the email is unknown, so the form cannot be used to discover accounts. Requests are rate-limited. Only the token hash is stored. The link is valid for `PASSWORD_RESET_LIFETIME_SECONDS` from issuance, which is 3600 seconds (one hour). A replacement reset invalidates the previous unused reset token for that user. The raw token is absent from logs and audit records.
- Source: Approved Q-013, Q-022; V10 §3.1, §24
- Entities: User, AccountToken (required later)
- Components: API, email provider
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-013. Coding waits for the approved AccountToken migration.
- Subscription: None
- Questions: None. Q-022 is resolved.

### AUTH-008 — A user resets a password with a single-use token

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: A valid unexpired unused reset token replaces passwordHash, marks that token used, and revokes the current AuthSession so every browser must sign in again. An expired, revoked, already-used, or wrong-purpose token does not change the password and does not revoke the session. Two concurrent submissions consume the token once.
- Source: Approved Q-013, Q-022; V10 §27.1
- Entities: User, AuthSession, AccountToken (required later)
- Components: API, PWA
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-007, AUTH-013. Coding waits for the approved AccountToken migration.
- Subscription: None
- Questions: None. Q-022 is resolved.

### AUTH-009 — A user changes their password

- Classification: User-facing
- Actor: Signed-in staff user
- Priority: P0
- Status: Not started
- Description: The user supplies the current password and a new one. The API stores only the new hash.
- Source: V10 §3.1
- Entities: User
- Components: API, PWA
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-004
- Subscription: None
- Questions: None

### AUTH-010 — A user updates their personal profile

- Classification: User-facing
- Actor: Staff user
- Priority: P1
- Status: Not started
- Description: The user updates their own name and phone on User. Role profiles stay on the business membership stories.
- Source: V10 §3.1
- Entities: User
- Components: API, PWA
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-004
- Subscription: None
- Questions: None

### AUTH-011 — A business owner cannot suspend a global account

- Classification: Cross-cutting security
- Actor: Business owner
- Priority: P3
- Status: Deferred
- Description: Deferred as an action. Release 1 has no actor who may set User.accountStatus to SUSPENDED or DISABLED. A business owner must not do it. Login still rejects an account that is not ACTIVE.
- Source: Approved Q-006; V10 §3.1
- Entities: User
- Components: API
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-004
- Subscription: None
- Questions: None. Q-006 is resolved. No Release 1 actor remains.

### AUTH-012 — The system rejects revoked, expired, or ineligible sessions

- Classification: Automated system
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: Every protected operation checks the live session, global account status, the active UserRole, and subscription eligibility. Deactivation takes effect on the next request. A previously issued access token cannot keep using a role whose `deactivatedAt` is set. Other roles and other businesses are unchanged. If no active role remains, the request is rejected even though the access token has not reached its expiry.
- Source: Approved Q-006; V10 §27.1
- Entities: AuthSession, User, UserRole, Subscription
- Components: API
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: AUTH-006, EMP-009, SUB-014
- Subscription: Operational routes require an active subscription.
- Questions: None. Q-006 is resolved.

### AUTH-013 — The system invalidates used or expired account tokens

- Classification: Automated system
- Actor: System
- Priority: P0
- Status: Not started
- Description: Email-verification and password-reset tokens are cryptographically random, stored only as hashes, bound to one user and one purpose, and single-use. `expiresAt` is written when the token is issued from the environment lifetime then in force. A replacement for the same user and purpose revokes the previous unused token inside one transaction. A partial unique index allows only one unused unrevoked token per user and purpose, so concurrent issuance cannot leave two live tokens. Consumption is one conditional update. Expired tokens may be deleted as technical housekeeping. That cleanup is not personal-data disposal. Staff invitations stay on Invitation, with `INVITATION_LIFETIME_SECONDS` of 604800 (seven days), which matches Version 10.
- Source: Approved Q-013, Q-022
- Entities: AccountToken (required later), User, Invitation
- Components: API
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: Coding waits for the approved AccountToken migration.
- Subscription: None
- Questions: None. Q-022 is resolved.

## BUS — Business onboarding

### BUS-001 — An owner opens a business

- Classification: User-facing
- Actor: Verified business owner
- Priority: P1
- Status: Foundation present
- Description: Owner registration and business creation are one transaction: User, Business, owner UserRole, BusinessOwnerProfile, and one Subscription in status incomplete. Email verification is sent after that commit and does not create the user. A failed or abandoned form before commit leaves no User. A retry after commit resumes the same business, customer, and subscription. Stripe Checkout stays outside the transaction. This corrects the earlier sequence that saved a User before any business existed.
- Source: Approved Q-001, corrected 6 December 2026; V10 §4, §27.6
- Entities: User, Business, UserRole, BusinessOwnerProfile, Subscription
- Components: API, PWA
- Database role: app_api
- Tenant context: The new business id is set in the same transaction before the inserts.
- Dependencies: SUB-001, AUTH-001
- Subscription: Operational access waits for SUB-005. Billing and verification stay available.
- Questions: None. Q-001 is corrected.

### BUS-003 — A business owner completes the business profile

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: Required business fields are collected before BUS-001 commits them. This story is the later completion of optional profile details and the logo.
- Source: Approved Q-001; V10 §4
- Entities: Business, Attachment
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001, SEC-006
- Subscription: The owner can do this while restoring billing, even if operational access is off.
- Questions: None. Q-001 is resolved.

### BUS-004 — A business owner updates business information

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: The owner updates business contact and address fields. The change is audited.
- Source: V10 §4, §11.3
- Entities: Business, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-003
- Subscription: None
- Questions: None

### BUS-005 — A user switches active business and role

- Classification: User-facing
- Actor: Staff user with more than one membership
- Priority: P1
- Status: Foundation present
- Description: The session stores the active business and active role from the user's active UserRole rows. Switching rechecks membership, role permissions, business status, and subscription eligibility.
- Source: Approved Q-005, Q-006; V10 §1
- Entities: UserRole, Business, Subscription, AuthSession
- Components: API, PWA
- Database role: app_api
- Tenant context: The newly selected business becomes the context.
- Dependencies: AUTH-004
- Subscription: An inactive business cannot be selected for operations.
- Questions: None. Q-005 is resolved.

### BUS-006 — A business owner transfers ownership

- Classification: User-facing
- Actor: Business owner
- Priority: P3
- Status: Deferred
- Description: Deferred to a future release. Release 1 has one owner per business and no ownership transfer.
- Source: Approved Q-008; V10 §16.1
- Entities: UserRole, BusinessOwnerProfile
- Components: None in Release 1
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: None
- Subscription: None
- Questions: None. Q-008 is resolved.

### BUS-007 — A business owner deactivates the business

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: The owner sets Business.status to INACTIVE and requests subscription cancellation. The database change commits even if Stripe is unavailable. An outbox job retries cancellation. Staff lose operational access. Rows are not deleted and there is no export.
- Source: Approved Q-009; V10 §27.5
- Entities: Business, Subscription, AuditEvent, OutboxEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001, SUB-012
- Subscription: None
- Questions: None. Q-009 is resolved.

## SUB — Subscription and billing

### SUB-001 — A prospective customer views subscription plans

- Classification: User-facing
- Actor: Prospective owner
- Priority: P1
- Status: Not started
- Description: The screen shows BASIC, BUSINESS, and PROFESSIONAL. Amounts come from Stripe prices, not from a local catalogue. The first onboarding step is this screen.
- Source: Approved Q-001, Q-002; V10 §27.6
- Entities: Subscription
- Components: PWA, Stripe
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: None. Q-021 is resolved. Prices are Stripe price ids in environment configuration, separate for development and production.
- Subscription: Displays the three plans.
- Questions: None. Q-021 is resolved.

### SUB-002 — A business owner confirms a subscription plan

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: After the business and incomplete subscription exist, the owner confirms the plan. Employees are not billed. A retry updates the same subscription row.
- Source: Approved Q-001, Q-002
- Entities: Subscription
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001, SUB-001
- Subscription: None
- Questions: None. Q-021 is resolved.

### SUB-003 — A business owner completes Stripe Checkout

- Classification: External integration
- Actor: Business owner
- Priority: P1
- Status: Not started
- Description: The API reuses or creates a Stripe Customer for the Business, then a Checkout Session for the selected price and business id. The success page does not activate the subscription. Abandoned checkout keeps the user and business so the owner can resume.
- Source: Approved Q-001, Q-016
- Entities: Subscription
- Components: API, Stripe
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-002
- Subscription: None
- Questions: None. Q-021 is resolved.

### SUB-004 — The system processes a Stripe subscription event

- Classification: External integration
- Actor: Stripe
- Priority: P1
- Status: Not started
- Description: A verified webhook updates the one Subscription for that business. Duplicate events do not create another customer or subscription. An unknown Stripe status is stored as incomplete and is never treated as active.
- Source: Approved Q-001, Q-002
- Entities: Subscription, ProcessedEvent
- Components: API webhook
- Database role: app_api
- Tenant context: The business id comes from Stripe metadata, then the transaction sets context.
- Dependencies: SUB-003, SYS-004
- Subscription: None
- Questions: None. Q-001 and Q-002 are resolved.

### SUB-005 — The system activates the subscription

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: Status becomes active only when the webhook confirms the Stripe subscription and the successful payment. currentPeriodEnd is taken from Stripe. There is no past-due grace period.
- Source: Approved Q-002
- Entities: Subscription
- Components: API webhook
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-004
- Subscription: Operational access starts only at active.
- Questions: None. Q-002 is resolved.

### SUB-006 — A business owner views subscription details

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: The owner sees the current plan, status, and period end for their own business.
- Source: V10 §27.6
- Entities: Subscription
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005
- Subscription: None
- Questions: None

### SUB-007 — A business owner upgrades their subscription

- Classification: External integration
- Actor: Business owner
- Priority: P2
- Status: Not started
- Description: The owner requests a higher plan in Stripe. The local plan changes only when the webhook confirms it.
- Source: Approved Q-002
- Entities: Subscription
- Components: API, Stripe
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005
- Subscription: The new plan applies after the webhook.
- Questions: None. Q-021 is resolved.

### SUB-008 — A business owner downgrades their subscription

- Classification: External integration
- Actor: Business owner
- Priority: P2
- Status: Not started
- Description: The owner requests a lower plan. Notification entitlements change only after the webhook confirms the plan.
- Source: Approved Q-002, Q-011
- Entities: Subscription
- Components: API, Stripe
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005, SUB-014
- Subscription: Only the written channel rules change.
- Questions: None. Q-021 is resolved.

### SUB-009 — A business owner updates billing in the Stripe Customer Portal

- Classification: External integration
- Actor: Business owner
- Priority: P1
- Status: Not started
- Description: Only the owner of that business can open the Customer Portal for payment method and billing details. Card data is not stored.
- Source: Approved Q-016
- Entities: Subscription
- Components: API, Stripe Customer Portal
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-003
- Subscription: Available to the owner even when operational access is off.
- Questions: None. Q-016 is resolved.

### SUB-010 — The system processes a successful recurring payment

- Classification: External integration
- Actor: Stripe
- Priority: P1
- Status: Not started
- Description: A verified invoice-paid webhook refreshes currentPeriodEnd and can return the status to active. A repeated event is idempotent.
- Source: Approved Q-002
- Entities: Subscription, ProcessedEvent
- Components: API webhook
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005, SYS-004
- Subscription: None
- Questions: None. Q-002 is resolved.

### SUB-011 — The system handles a failed payment

- Classification: External integration
- Actor: Stripe
- Priority: P1
- Status: Not started
- Description: A failed payment sets past_due or unpaid. Neither status grants operational access. There is no grace period.
- Source: Approved Q-002, Q-006
- Entities: Subscription
- Components: API webhook
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005, SUB-014
- Subscription: Employees lose operational access. The owner keeps billing access.
- Questions: None. Q-002 is resolved.

### SUB-012 — A business owner cancels their subscription

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Not started
- Description: Cancellation is requested in Stripe and retried from the outbox if the provider call fails. Local status becomes canceled only when Stripe confirms it. Business rows remain.
- Source: Approved Q-009, Q-002
- Entities: Subscription, AuditEvent, OutboxEvent
- Components: API, Stripe
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005, BUS-007
- Subscription: Operational access ends when status is no longer active.
- Questions: None. Q-002 and Q-009 are resolved.

### SUB-013 — A business owner reactivates their subscription

- Classification: User-facing
- Actor: Business owner
- Priority: P2
- Status: Not started
- Description: The owner resumes Checkout for the same Stripe Customer and business. Access returns only after a verified webhook sets status to active.
- Source: Approved Q-001, Q-002
- Entities: Subscription
- Components: API, Stripe
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-012
- Subscription: None
- Questions: None. Q-021 is resolved.

### SUB-014 — The system evaluates subscription entitlements

- Classification: Cross-cutting security
- Actor: System
- Priority: P0
- Status: Not started
- Description: One TypeScript entitlement service separates status validation, plan configuration, entitlement evaluation, and backend enforcement. Release 1 configures only the notification centre and push rules. Status must be active for operational access. Unknown statuses are not active. No feature tables are added.
- Source: Approved Q-002, Q-011; V10 §18.4
- Entities: Subscription
- Components: API, worker
- Database role: app_api, app_worker
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-005
- Subscription: This is the only entitlement implementation.
- Questions: None. Q-011 is resolved.

### SUB-015 — A business owner views invoices in the Stripe Customer Portal

- Classification: External integration
- Actor: Business owner
- Priority: P2
- Status: Not started
- Description: Invoice history stays in Stripe. PostgreSQL keeps the Stripe customer and subscription ids already on Subscription. No local invoice table and no card data.
- Source: Approved Q-016
- Entities: Subscription
- Components: PWA, Stripe Customer Portal
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUB-009
- Subscription: None
- Questions: None. Q-016 is resolved.

### SUB-016 — The system handles duplicate or out-of-order Stripe webhooks

- Classification: External integration
- Actor: System
- Priority: P1
- Status: Not started
- Description: Every webhook is signature-checked. A duplicate or older event must not create a second business, customer, or subscription, and must not turn an unknown status into active.
- Source: Approved Q-001, Q-002
- Entities: Subscription, ProcessedEvent
- Components: API webhook
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SYS-004
- Subscription: None
- Questions: None. Q-002 is resolved.

## EMP — Staff invitations and membership

### EMP-001 — An authorised user invites a supervisor

- Classification: User-facing
- Actor: Business owner or receptionist
- Priority: P1
- Status: Foundation present
- Description: The inviter creates an Invitation for SUPERVISOR. A supervisor or cleaner cannot send this invitation.
- Source: V10 §16.1; Proposal V7 §1
- Entities: Invitation, AuditEvent, OutboxEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001
- Subscription: None
- Questions: None

### EMP-002 — A business owner invites a receptionist

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: Only the owner can invite a receptionist. The invitation expires after seven days.
- Source: V10 §16.1
- Entities: Invitation, AuditEvent, OutboxEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001
- Subscription: None
- Questions: None

### EMP-003 — An authorised user invites a cleaner

- Classification: User-facing
- Actor: Business owner, receptionist, or supervisor
- Priority: P1
- Status: Foundation present
- Description: Those three roles can invite a cleaner. The cleaner cannot invite anyone.
- Source: V10 §16.1; Proposal V7 §1
- Entities: Invitation, AuditEvent, OutboxEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001
- Subscription: None
- Questions: None

### EMP-004 — An invited person accepts an invitation

- Classification: User-facing
- Actor: Invitee
- Priority: P1
- Status: Foundation present
- Description: There is no standalone employee registration, and acceptance does not require an operational sign-in. A new person sets a password and the acceptance transaction creates the User, the UserRole, and the role profile together. An existing person reuses that User. If the invited role already has a deactivated row for that user and business, acceptance clears `deactivatedAt` on that row and does not insert a second one. If the person has never held the role, acceptance inserts the row. If the transaction rolls back, a brand-new User is not left behind. The owner still chooses, on a different invitation, whether to leave the current role active or deactivate it first.
- Source: Approved Q-005, Q-007; V10 §16.1
- Entities: Invitation, User, UserRole, SupervisorProfile, ReceptionistProfile, CleanerProfile, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Context is the invitation's business, checked from the token, not from the browser.
- Dependencies: EMP-001 or EMP-002 or EMP-003
- Subscription: None
- Questions: None. Q-005 and Q-007 are resolved.

### EMP-005 — An authorised user resends or revokes an invitation

- Classification: User-facing
- Actor: The role that was allowed to send it
- Priority: P1
- Status: Foundation present
- Description: Resend revokes the previous token and stores a new hash. Revoke sets REVOKED and revokedAt. Both are audited.
- Source: V10 §16.1
- Entities: Invitation, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-001
- Subscription: None
- Questions: None

### EMP-006 — An authorised user views employees

- Classification: User-facing
- Actor: Business owner; supervisor for assigned sites
- Priority: P1
- Status: Foundation present
- Description: The owner sees the business membership list. A supervisor sees cleaners relevant to assigned sites. Profiles are included only for visible people.
- Source: V10 §3, §27.4
- Entities: User, UserRole, CleanerProfile, SupervisorProfile, ReceptionistProfile
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004
- Subscription: None
- Questions: None

### EMP-007 — An authorised user updates an employee profile

- Classification: User-facing
- Actor: Business owner or the profile's manager role
- Priority: P1
- Status: Foundation present
- Description: Editable fields are the role profile, such as employee number and employment status. The actor cannot edit another business.
- Source: V10 §3.3
- Entities: CleanerProfile, SupervisorProfile, ReceptionistProfile, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004
- Subscription: None
- Questions: None

### EMP-008 — A business owner changes employee roles by invitation

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Not started
- Description: The owner either deactivates the current role and invites a different role, or leaves the current role active and invites an additional role. The existing User is reused. The current role row is not overwritten. An invitation for a role the person already holds and that is still active is rejected. Restoring a deactivated role is EMP-010 and does use a new invitation.
- Source: Approved Q-007
- Entities: UserRole, Invitation, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-005, EMP-009
- Subscription: None
- Questions: None. Q-007 is resolved.

### EMP-009 — A business owner deactivates one role in the business

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Not started
- Description: The owner deactivates one UserRole of another person in this business by setting UserRole.deactivatedAt. The row stays. Other roles in this business and memberships in other businesses stay as they are. The global account is not suspended and is not deleted. The owner's own role cannot be deactivated here. The affected role loses permission on the next request, including a request that still carries an unexpired access token. The change is written to AuditEvent in the same transaction. Restoring the role is EMP-010.
- Source: Approved Q-006, Q-007
- Entities: UserRole, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004
- Subscription: None
- Questions: None. Q-006 is resolved.

### EMP-010 — A business owner reactivates an existing role

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Not started
- Description: The owner does not clear `deactivatedAt` from a screen that bypasses invitations. Restoring a role sends a new invitation for that same role. When the person accepts, EMP-004 clears `deactivatedAt` on the existing row. A second UserRole row is not created. The acceptance is audited. A role the person has never held is still EMP-008.
- Source: Approved Q-007, corrected again on 6 December 2026. The earlier direct-reactivation note is withdrawn.
- Entities: UserRole, Invitation, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-009
- Subscription: None
- Questions: None. Q-007 is resolved.

## SITE — Sites, assignments, and site QR labels

### SITE-001 — An authorised user creates a site

- Classification: User-facing
- Actor: Business owner, receptionist, or supervisor
- Priority: P1
- Status: Foundation present
- Description: The user creates a Site in their business with address, time zone, and status. A supervisor remains limited to authorised sites afterwards. When a supervisor creates a site, the authenticated supervisor is assigned automatically in the same transaction. A supervisor cannot choose another supervisor.
- Source: V10 §4, §13
- Entities: Site, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001
- Subscription: None
- Questions: None

### SITE-002 — An authorised user views sites

- Classification: User-facing
- Actor: Business owner, receptionist, or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The owner and receptionist see every site in the business. A supervisor sees assigned sites only.
- Source: V10 §14; Proposal V7 §9
- Entities: Site
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-001
- Subscription: None
- Questions: None

### SITE-003 — An authorised user updates a site

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The user updates address, contact, and site details within the same authorisation as SITE-002.
- Source: V10 §4, §14
- Entities: Site, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-002
- Subscription: None
- Questions: None

### SITE-004 — An authorised user deactivates a site

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The site becomes INACTIVE. It is not archived and not deleted. Historical attendance and inspections remain.
- Source: V10 §4; Proposal V7 §10
- Entities: Site, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-001
- Subscription: None
- Questions: None

### SITE-005 — An authorised user sets the site supervisor

- Classification: User-facing
- Actor: Business owner or receptionist
- Priority: P1
- Status: Foundation present
- Description: Site.supervisorId points at one supervisor who already has an active supervisor profile in the business. The owner or receptionist can assign or replace that supervisor. A supervisor cannot assign, replace, or invite another supervisor. A supervisor may be responsible for more than one site. Replacement changes only the site supervisor and does not change existing shifts, cleaner assignments, or attendance history. Assignment-dependent access follows the new supervisor. Approved 1 January 2027.
- Source: V10 §5, §26
- Entities: Site, SupervisorProfile, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004, SITE-001
- Subscription: None
- Questions: None

### SITE-006 — An authorised user assigns a cleaner to a shift

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The assignment links a cleaner to a ShiftSchedule. It is not a direct site membership.
- Source: V10 §5, §13
- Entities: SiteAssignment, ShiftSchedule, CleanerProfile
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SCH-001, EMP-004
- Subscription: None
- Questions: None

### SITE-007 — An authorised user ends a shift assignment

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The assignment becomes ENDED. The row is kept. Conversation membership is not removed automatically.
- Source: V10 §5, §17
- Entities: SiteAssignment, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-006
- Subscription: None
- Questions: None

### SITE-010 — An authorised user registers a site QR label

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: One site has one logical QRLabel, not one row per printed copy. Entrance, kitchen, and reception copies are the same record and the same token. A site has at most one ACTIVE QRLabel. Historical PENDING and RETIRED rows remain. `tokenHash` is globally unique, including retired values, so an old token cannot be reused. The application does not ask for a physical location in order to register another copy. `labelNumber`, `locationDescription`, and `installedAt` still exist from Version 10 section 6.1 and are not dropped until a separate approval. The `DAMAGED` status remains in the enum and is not part of this workflow.
- Source: Approved Q-004, corrected 6 December 2026; V10 §6 as amended in `DATABASE_MIGRATION_REVIEW.md`
- Entities: QRLabel, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-001
- Subscription: None
- Questions: None. Q-004 is resolved.

### SITE-011 — A supervisor replaces a site QR identity

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: The assigned supervisor starts a replacement. The current QRLabel stays ACTIVE. A new QRLabel is created as PENDING and linked by `newQRLabelId`. The supervisor prints that one code and replaces the physical copies. Those copies are not separate rows. Confirmation, in one transaction, retires the old QRLabel, activates the new one, sets the replacement to CONFIRMED, and fills `confirmedByUserId` and `confirmedAt`, then writes the audit event. The old row is retired before the new row is activated so the one-active index holds. Cancellation leaves the old QRLabel ACTIVE, marks the replacement CANCELLED, and keeps the generated QRLabel unused. A site can have only one PENDING replacement. Another cannot start until that one is cancelled or confirmed. Only PENDING, CONFIRMED, and CANCELLED are used. There is no IN_PROGRESS or PENDING_CONFIRMATION. Equipment labels do not use this workflow. Receptionists may view, download, and print an existing site QR code. They must not start, confirm, cancel, or otherwise perform a site QR replacement. A receptionist replacement request returns HTTP 403 before any QR token, replacement row, or audit event is written. Approved 1 January 2027.
- Source: Approved Q-004; V10 §6.2, preserved
- Entities: QRLabel, QRReplacement, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-010
- Subscription: None
- Questions: None. Q-004 is resolved.

## SCH — Shift schedules

### SCH-001 — A supervisor creates a shift schedule

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The user creates a ShiftSchedule for one site with a name, days, start, duration, and effective dates.
- Source: V10 §5; Proposal V7 §2
- Entities: ShiftSchedule, Site
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-001
- Subscription: None
- Questions: None

### SCH-002 — A shift schedule defines its recurrence

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: Days of the week and effective dates are the recurrence. The system does not generate separate task or shift-instance rows.
- Source: V10 §5
- Entities: ShiftSchedule
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SCH-001
- Subscription: None
- Questions: None

### SCH-006 — A cleaner views assigned shifts

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: The cleaner sees their SiteAssignment rows and the related shift times. They do not see a task list.
- Source: V10 §5; Proposal V7 §2
- Entities: SiteAssignment, ShiftSchedule
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-006
- Subscription: None
- Questions: None

### SCH-010 — A supervisor changes a future shift schedule

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: The user edits a schedule that has not been cancelled. Past attendance rows keep the duration they snapshotted.
- Source: V10 §5
- Entities: ShiftSchedule, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SCH-001
- Subscription: None
- Questions: None

### SCH-012 — A supervisor cancels a shift schedule

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: ScheduleStatus becomes CANCELLED. Existing attendance history is retained.
- Source: V10 §5
- Entities: ShiftSchedule, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SCH-001
- Subscription: None
- Questions: None

## ATT — Attendance

### ATT-001 — A cleaner scans a site QR code to check in

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: An active shared site identity plus a valid assignment opens check-in. A signed-in cleaner can scan the site QR in the app or open the printed QR link; both use the same authenticated check-in POST. The server records the time and snapshots the expected duration. One open attendance exists per cleaner. A second scan of the same site restores that open attendance.
- Source: Approved Q-004; V10 §5; Proposal V7 §2
- Entities: Attendance, QRLabel, SiteAssignment, ShiftSchedule
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-006, SITE-010, TEC-001
- Subscription: None
- Questions: None. Q-004 is resolved.

### ATT-002 — A cleaner checks out

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: Checkout does not require another scan. The server records checkedOutAt and the elapsed duration.
- Source: Proposal V7 §2
- Entities: Attendance
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: ATT-001
- Subscription: None
- Questions: None

### ATT-005 — The system validates attendance eligibility

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: Check-in requires an active label, a matching assignment, and no other open attendance for that cleaner. Failed or offline attempts are not attendance.
- Source: Proposal V7 §2; V10 §27.5
- Entities: Attendance, SiteAssignment, QRLabel
- Components: API
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: ATT-001
- Subscription: None
- Questions: None

### ATT-006 — The system reminds a cleaner to check out

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: At the snapshotted finish time the system reminds the cleaner once. It does not check them out and does not invent a timestamp.
- Source: Proposal V7 §2
- Entities: Attendance, OutboxEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: ATT-001, NTF-006, SYS-002
- Subscription: The reminder is a required contextual alert.
- Questions: Q-017

### ATT-007 — A cleaner views their attendance history

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: The cleaner sees their own attendance rows, including actual times and durations.
- Source: Proposal V7 §2
- Entities: Attendance
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: ATT-001
- Subscription: None
- Questions: None

### ATT-010 — A manager reviews attendance

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The viewer sees actual timestamps, expected and recorded duration, site, cleaner, and reminder state. There is no timesheet approval.
- Source: Proposal V7 §2, §9
- Entities: Attendance
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: ATT-001
- Subscription: None
- Questions: None

### ATT-011 — An authorised user exports attendance

- Classification: User-facing
- Actor: Business owner
- Priority: P3
- Status: Deferred
- Description: Deferred to Release 2. Release 1 is the on-screen review in ATT-010. No CSV, Excel, or PDF export.
- Source: Approved Q-019
- Entities: Attendance
- Components: None in Release 1
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: ATT-010
- Subscription: None
- Questions: None. Q-019 is resolved.

## PUB — Public cleaning reports

### PUB-001 — A member of the public scans a site QR code

- Classification: User-facing
- Actor: Public reporter
- Priority: P1
- Status: Foundation present
- Description: An active logical site QR identity opens a page with staff login and one cleaning-report form. Printed copies of that identity are not separate records. The page states it is not an emergency service.
- Source: Approved Q-004; Proposal V7 §1, §6
- Entities: QRLabel
- Components: PWA, public API
- Database role: app_public_report
- Tenant context: The token is resolved inside the database. The client does not send a business id.
- Dependencies: SITE-010
- Subscription: None
- Questions: None. Q-004 is resolved.

### PUB-002 — A member of the public submits a cleaning report

- Classification: User-facing
- Actor: Public reporter
- Priority: P1
- Status: Foundation present
- Description: The report stores type, description, optional contact, and server time as RECEIVED. Anonymous submission is allowed.
- Source: V10 §10; Proposal V7 §6
- Entities: PublicReport
- Components: Public API
- Database role: app_public_report
- Tenant context: submit_public_report sets the business from the label.
- Dependencies: PUB-004
- Subscription: None
- Questions: None

### PUB-003 — A reporter attaches a photograph to a new report

- Classification: User-facing
- Actor: Public reporter
- Priority: P1
- Status: Not started
- Description: The person submits one form. The PWA prepares the photograph first (SEC-011). The backend resolves the site QR token and creates the report. It then signs an upload token for that report id, the report's business id, the purpose `PUBLIC_REPORT_PHOTO`, and a 600-second expiry. The token is not stored. The signing secret stays on the server. The backend checks the signature, purpose, and expiry before it calls the restricted function. The person may attach one, two, or three photographs. The maximum is `PHOTO_MAX_ATTACHMENTS` (3), and each file must be within `ATTACHMENT_MAX_BYTES` (5242880). Each photograph has its own signed token and its own SAS, which expires no later than that token. A failed upload keeps the report and retries that same attachment. A fourth anonymous photograph is rejected. An AVAILABLE attachment cannot be overwritten. The client cannot send a business id, site id, or storage path. The site QR token by itself cannot authorise an upload.
- Source: Approved Q-020, Q-023, Q-028; V10 §27.2
- Entities: PublicReport, Attachment
- Components: Public API, PWA, blob storage, worker
- Database role: app_public_report, app_worker
- Tenant context: The restricted function checks the report created from the active site QR. The public role still cannot select business or site rows. The signed business id must match the report.
- Dependencies: PUB-002, SEC-006, SEC-011, the photograph count check
- Subscription: None
- Questions: None. Q-028 is resolved.

### PUB-004 — The system resolves one site from a shared QR token

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: submit_public_report already requires exactly one ACTIVE QRLabel for the token hash, takes the business from that label's site, and rejects every other status. That matches one logical identity per token. No change to the function body is required. PENDING and RETIRED tokens stay unusable. The caller still cannot pass a business id. The applied migration updated the function comment to say this.
- Source: Approved Q-004; prisma/rls/submit-public-report.sql
- Entities: QRLabel, Site, PublicReport
- Components: Database function
- Database role: app_public_report
- Tenant context: Set inside the security-definer function after the shared token resolves to one site.
- Dependencies: SITE-010
- Subscription: None
- Questions: None. Q-004 is resolved.

### PUB-005 — The system rate-limits public submissions

- Classification: Cross-cutting security
- Actor: System
- Priority: P1
- Status: Not started
- Description: The public endpoint limits repeated submissions and upload attempts. The database function remains the only write path.
- Source: V10 §27.2; Proposal V7 §6
- Entities: PublicReport
- Components: Public API
- Database role: app_public_report
- Tenant context: Same as PUB-004.
- Dependencies: PUB-002
- Subscription: None
- Questions: None

### PUB-006 — Authorised staff view incoming reports

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The owner sees the business. The site supervisor sees that site. Reception is not a report queue.
- Source: Proposal V7 §6, §9
- Entities: PublicReport
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: PUB-002
- Subscription: None
- Questions: None

### PUB-007 — The system routes a report to the site supervisor

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: The report's supervisor is the site's supervisor. A receptionist does not assign it.
- Source: Proposal V7 §6
- Entities: PublicReport, Site
- Components: API
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-005, PUB-002
- Subscription: None
- Questions: None

### PUB-008 — A supervisor assigns corrective work to a cleaner

- Classification: User-facing
- Actor: Assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The supervisor sets assignedCleanerId to a cleaner assigned to that site.
- Source: Proposal V7 §6
- Entities: PublicReport, SiteAssignment
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: PUB-007
- Subscription: None
- Questions: None

### PUB-009 — A cleaner updates work on an assigned report

- Classification: User-facing
- Actor: Assigned cleaner
- Priority: P1
- Status: Foundation present
- Description: The cleaner can move work to IN_PROGRESS and add completion notes. Photographs are optional. The report row is saved first. Each photograph is then uploaded with its own signed token, and `uploadedByUserId` is the cleaner. One, two, or three photographs are allowed, and a fourth is rejected. These do not count toward the anonymous public photographs. The cleaner does not dismiss the report.
- Source: Proposal V7 §6; Approved Q-028
- Entities: PublicReport, Attachment, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: PUB-008, SEC-006
- Subscription: None
- Questions: None

### PUB-010 — A supervisor resolves or dismisses a report

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: Terminal statuses are RESOLVED and DISMISSED_INVALID. Dismissal requires a reason. The row is kept and the transition is audited. Reopen is not a status.
- Source: Proposal V7 §6
- Entities: PublicReport, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: PUB-006
- Subscription: None
- Questions: None

### PUB-012 — The system notifies the reporter of resolution

- Classification: External integration
- Actor: System
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 does not email public reporters. Status stays visible only to authorised staff.
- Source: Approved Q-014
- Entities: PublicReport
- Components: None in Release 1
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: PUB-010
- Subscription: None
- Questions: None. Q-014 is resolved.

## EQP — Equipment and faults

### EQP-001 — An authorised user registers equipment

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: Equipment is created for one site, and exactly one EquipmentQRLabel is created in the same transaction. The asset tag is optional.
- Source: V10 §7; Proposal V7 §4
- Entities: Equipment, EquipmentQRLabel, Business
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-001
- Subscription: None
- Questions: None

### EQP-002 — An authorised user views equipment

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The user sees equipment for authorised sites, including the permanent QR identity and condition.
- Source: Proposal V7 §9
- Entities: Equipment, EquipmentQRLabel
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001
- Subscription: None
- Questions: None

### EQP-003 — An authorised user updates equipment details

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The user updates name, serial number, brand, model, and notes. The permanent QR identity does not change.
- Source: V10 §7
- Entities: Equipment, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001
- Subscription: None
- Questions: None

### EQP-006 — A cleaner reports damaged equipment

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: A signed-in cleaner creates an EquipmentFault as PENDING without scanning a site QR. The fault row is saved first. Photographs are optional. When present, each one uses a signed upload token, the same image types, and the same per-file size. One, two, or three photographs are allowed, and a fourth is rejected.
- Source: Proposal V7 §4
- Entities: EquipmentFault, Attachment
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001, SEC-006, SEC-011
- Subscription: None
- Questions: None

### EQP-009 — A supervisor marks a fault done

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: The supervisor sets DONE with completion notes, time, and actor. Repair booking stays outside the product. History is kept.
- Source: Proposal V7 §4
- Entities: EquipmentFault, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-006
- Subscription: None
- Questions: None

### EQP-010 — An authorised user transfers equipment between sites

- Classification: User-facing
- Actor: Business owner or supervisor
- Priority: P2
- Status: Foundation present
- Description: The equipment moves to another site in the same business. The permanent QR label stays the same. The move is audited.
- Source: V10 §7
- Entities: Equipment, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001
- Subscription: None
- Questions: None

### EQP-011 — An authorised user retires equipment

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: Condition becomes RETIRED. The row and its fault history remain.
- Source: V10 §7; Proposal V7 §10
- Entities: Equipment, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001
- Subscription: None
- Questions: None

### EQP-012 — An authorised user reprints an equipment QR label

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P2
- Status: Foundation present
- Description: Reprint uses the same permanent token and records the actor, time, and reason. It does not create a QRReplacement.
- Source: V10 §7.3; Proposal V7 §4
- Entities: EquipmentQRLabel, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001
- Subscription: None
- Questions: None

## SUP — Supply catalogue and requests

### SUP-001 — An authorised user registers a catalogue item

- Classification: User-facing
- Actor: Business owner or receptionist
- Priority: P1
- Status: Foundation present
- Description: The item is a business-wide catalogue row. Supervisors and cleaners cannot create it.
- Source: V10 §8; Proposal V7 §3
- Entities: SupplyItem
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: BUS-001
- Subscription: None
- Questions: None

### SUP-002 — An authorised user views the supply catalogue

- Classification: User-facing
- Actor: Staff in the business
- Priority: P1
- Status: Foundation present
- Description: Staff can see active catalogue items for their business. This is not a stock-on-hand view.
- Source: Proposal V7 §3
- Entities: SupplyItem
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUP-001
- Subscription: None
- Questions: None

### SUP-003 — An authorised user updates a catalogue item

- Classification: User-facing
- Actor: Business owner or receptionist
- Priority: P1
- Status: Foundation present
- Description: The owner or receptionist edits, activates, or deactivates an item. Historical request lines keep their item reference.
- Source: Proposal V7 §3
- Entities: SupplyItem, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUP-001
- Subscription: None
- Questions: None

### SUP-005 — A cleaner requests supplies without a QR scan

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: The cleaner selects an authorised site and catalogue quantities. The request starts as SUBMITTED.
- Source: Proposal V7 §3
- Entities: SupplyRequest, SupplyRequestLine
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUP-001, SITE-006
- Subscription: None
- Questions: None

### SUP-006 — A supervisor reviews a supply request

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: The reviewer may amend quantities, request changes, approve, or decline. Original and approved quantities both remain. Audit and outbox rows commit with the decision.
- Source: Proposal V7 §3; V10 §20.7
- Entities: SupplyRequest, SupplyRequestLine, AuditEvent, OutboxEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUP-005, SYS-001
- Subscription: None
- Questions: None

### SUP-012 — A receptionist views approved supply requests

- Classification: User-facing
- Actor: Receptionist
- Priority: P1
- Status: Foundation present
- Description: Any receptionist in the business sees every APPROVED request, with site, requester, approver, lines, and approval time. Pending requests stay hidden. There is no office filter.
- Source: Approved Q-015; V10 §8.2
- Entities: SupplyRequest, SupplyRequestLine
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SUP-006
- Subscription: None
- Questions: None. Q-015 is resolved.

## MSG — Messaging

### MSG-001 — A user starts or reuses a direct conversation

- Classification: User-facing
- Actor: Staff participant
- Priority: P1
- Status: Foundation present
- Description: The exact two-person set in the business resolves to one Conversation. The actor must be a member and a participant.
- Source: V10 §17, §20.1
- Entities: Conversation, ConversationParticipant
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004
- Subscription: None
- Questions: None

### MSG-002 — A user starts a group conversation

- Classification: User-facing
- Actor: Staff participant
- Priority: P1
- Status: Foundation present
- Description: A group is a new conversation for that exact participant set. Participants are not added later.
- Source: V10 §17, §20.1
- Entities: Conversation, ConversationParticipant
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-001
- Subscription: None
- Questions: None

### MSG-004 — A participant sends a message

- Classification: User-facing
- Actor: Conversation participant
- Priority: P1
- Status: Foundation present
- Description: The message, conversation summary, audit row, and outbox row commit together. Realtime events fire after commit.
- Source: V10 §20.3
- Entities: Message, Conversation, AuditEvent, OutboxEvent
- Components: API, WebSocket
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-001, SYS-001
- Subscription: None
- Questions: None

### MSG-005 — A participant sends a message attachment

- Classification: User-facing
- Actor: Conversation participant
- Priority: P3
- Status: Deferred
- Description: Messages are text only for now. A participant cannot attach a photograph or any other file. The private file pipeline is not used for messages until a later decision.
- Source: Approved Q-030; V10 §27.2
- Entities: Message, Attachment
- Components: API, blob storage, worker
- Database role: app_api, app_worker
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-004
- Subscription: None
- Questions: None. Q-030 is resolved. Message attachments are deferred.

### MSG-006 — A user views conversations and history

- Classification: User-facing
- Actor: Conversation participant
- Priority: P1
- Status: Foundation present
- Description: History respects that participant's historyHiddenAt. Hidden earlier messages stay hidden.
- Source: V10 §20.2
- Entities: Conversation, Message, ConversationParticipant
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-004
- Subscription: None
- Questions: None

### MSG-007 — A user reads messages by opening a conversation

- Classification: User-facing
- Actor: Conversation participant
- Priority: P1
- Status: Foundation present
- Description: Opening the conversation marks currently unseen messages from other senders as seen and writes MessageRead rows.
- Source: V10 §20.4
- Entities: Message, MessageRead, Conversation
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-006
- Subscription: None
- Questions: None

### MSG-008 — The system maintains the conversation unseen indicator

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: hasUnseenMessage is a conversation-level flag. It is not a per-user unread count. MessageRead is the per-reader record.
- Source: V10 §17.1, §20.4
- Entities: Conversation, Message, MessageRead
- Components: API
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-007
- Subscription: None
- Questions: None

### MSG-009 — The sender edits a message before anyone sees it

- Classification: User-facing
- Actor: Message sender
- Priority: P1
- Status: Foundation present
- Description: The update succeeds only when seenAt and deletedAt are still null. Zero rows means a conflict.
- Source: V10 §20.5
- Entities: Message, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-004
- Subscription: None
- Questions: None

### MSG-010 — The sender deletes a message before anyone sees it

- Classification: User-facing
- Actor: Message sender
- Priority: P1
- Status: Foundation present
- Description: Deletion clears the text, sets deletedAt, and keeps the row. The client shows that the message was deleted.
- Source: V10 §20.5
- Entities: Message, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-004
- Subscription: None
- Questions: None

### MSG-012 — The system delivers message events after commit

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Not started
- Description: WebSocket updates go to authorised participants after commit. Reconnect loads state from the database. Notification delivery is NTF-001.
- Source: V10 §17, §22
- Entities: Message, OutboxEvent
- Components: API, worker, WebSocket
- Database role: app_api, app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: MSG-004, SYS-001
- Subscription: Push delivery also follows SUB-014.
- Questions: None

### MSG-013 — A participant hides a conversation for themselves

- Classification: User-facing
- Actor: Conversation participant
- Priority: P1
- Status: Foundation present
- Description: Hide sets only that participant's historyHiddenAt. A later message makes the conversation visible again without revealing hidden history.
- Source: V10 §20.2
- Entities: ConversationParticipant
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-006
- Subscription: None
- Questions: None

### MSG-014 — A participant searches visible message text

- Classification: User-facing
- Actor: Conversation participant
- Priority: P2
- Status: Foundation present
- Description: Search covers message text the participant is allowed to see. It does not search participant names or deleted text.
- Source: V10 §17, §21
- Entities: Message, ConversationParticipant
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-006
- Subscription: None
- Questions: None

## QLT — Inspections

### QLT-001 — A supervisor creates an inspection template

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The first template version belongs to one site and contains its own checklist items.
- Source: V10 §9; Proposal V7 §5
- Entities: InspectionTemplate, InspectionTemplateItem
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-001
- Subscription: None
- Questions: None

### QLT-002 — A supervisor issues a new template version

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: A change creates a new version and new items. The previous version stays for historical inspections. Only one version is active.
- Source: V10 §9, §26
- Entities: InspectionTemplate, InspectionTemplateItem
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-001, TEC-001
- Subscription: None
- Questions: None

### QLT-003 — A supervisor starts an inspection from the site QR

- Classification: User-facing
- Actor: Assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The supervisor scans an active shared site identity for that site. There is no separate inspection-appointment record.
- Source: Approved Q-004; Proposal V7 §5
- Entities: Inspection, QRLabel, Site
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-001, SITE-010
- Subscription: None
- Questions: None. Q-004 is resolved.

### QLT-004 — A supervisor records inspection results

- Classification: User-facing
- Actor: Assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The inspection stores the exact template version and item outcomes PASS, NEEDS_ATTENTION, or NOT_APPLICABLE. Completed aggregates are not edited later.
- Source: Proposal V7 §5
- Entities: Inspection, InspectionItemResult
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-003
- Subscription: None
- Questions: None

### QLT-006 — A supervisor uploads inspection photographs

- Classification: User-facing
- Actor: Assigned supervisor
- Priority: P1
- Status: Not started
- Description: The inspection record is saved first. Photographs are optional and are then uploaded with a signed token for that inspection. One, two, or three photographs are allowed on that inspection, and a fourth is rejected. The same image types and per-file size apply. Before-photos and after-photos share this maximum rather than each having a separate count of three.
- Source: V10 §27.2; Proposal V7 §5
- Entities: Inspection, Attachment
- Components: API, blob storage, worker
- Database role: app_api, app_worker
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-004, SEC-006, SEC-011
- Subscription: None
- Questions: None

### QLT-007 — A supervisor assigns a corrective cleaner

- Classification: User-facing
- Actor: Assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: A NEEDS_ATTENTION item records the responsible cleaner. That cleaner can then respond.
- Source: Proposal V7 §5
- Entities: InspectionItemResult
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-004
- Subscription: None
- Questions: None

### QLT-008 — A cleaner submits an inspection response

- Classification: User-facing
- Actor: Assigned cleaner
- Priority: P1
- Status: Foundation present
- Description: The cleaner adds a new InspectionResponse. The response row is saved first. Photographs are optional and are then uploaded with a signed token for that response. One, two, or three photographs are allowed, and a fourth is rejected. A later review that needs more work creates another response. Earlier responses stay.
- Source: V10 §26; Proposal V7 §5
- Entities: InspectionResponse, Attachment
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-007, SEC-006, SEC-011
- Subscription: None
- Questions: None

### QLT-009 — A supervisor reviews an inspection response

- Classification: User-facing
- Actor: Assigned supervisor or owner
- Priority: P1
- Status: Foundation present
- Description: The decision is APPROVED or FURTHER_ATTENTION. The review does not overwrite the response.
- Source: Proposal V7 §5
- Entities: InspectionResponse, InspectionItemResult, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-008
- Subscription: None
- Questions: None

### QLT-010 — An authorised user reviews inspection history

- Classification: User-facing
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: Completed inspections and their results remain readable and are not mutated.
- Source: Proposal V7 §5, §9
- Entities: Inspection, InspectionItemResult, InspectionResponse
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-004
- Subscription: None
- Questions: None

## NTF — Notifications

### NTF-001 — The system creates a notification for a business event

- Classification: Automated system
- Actor: Worker
- Priority: P1
- Status: Foundation present
- Description: After commit, the worker creates one Notification per eligible recipient from the approved eight-type catalogue, and one NotificationDelivery per allowed channel. Operational email and SMS are not sent.
- Source: Approved Q-003, Q-017; V10 §18
- Entities: Notification, NotificationType, NotificationDelivery, OutboxEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: SYS-002, SUB-014
- Subscription: In-app follows the centre rules. Push follows Professional.
- Questions: None. Q-017 is resolved.

### NTF-002 — A user views notifications or contextual alerts

- Classification: User-facing
- Actor: Staff user
- Priority: P1
- Status: Foundation present
- Description: Business and Professional plans have a notification centre. Basic keeps the required public-report and checkout alerts on the relevant screens and has no centre.
- Source: Approved Q-011, Q-017; V10 §18.4, §18.5
- Entities: Notification
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: NTF-001, SUB-014
- Subscription: Centre requires Business or Professional.
- Questions: None. Q-011 is resolved.

### NTF-003 — A user marks a notification as read

- Classification: User-facing
- Actor: Notification recipient
- Priority: P1
- Status: Foundation present
- Description: The recipient sets readAt on their own notification.
- Source: V10 §18.2
- Entities: Notification
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: NTF-002
- Subscription: Requires the notification centre.
- Questions: None

### NTF-004 — A user marks visible notifications as read

- Classification: User-facing
- Actor: Notification recipient
- Priority: P1
- Status: Foundation present
- Description: The same readAt update is applied to the recipient's visible unread notifications. It does not add a second read flag.
- Source: V10 §18.2
- Entities: Notification
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: NTF-003
- Subscription: Requires the notification centre.
- Questions: None

### NTF-005 — A user updates notification preferences

- Classification: User-facing
- Actor: Staff user
- Priority: P1
- Status: Foundation present
- Description: Preferences are per user, business, and type. Public report received and attendance checkout reminder stay on. A channel outside the plan cannot be enabled. Operational email cannot be enabled.
- Source: Approved Q-003, Q-011, Q-017
- Entities: NotificationPreference, NotificationType, Subscription
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: NTF-009, SUB-014
- Subscription: Push preference exists only on Professional.
- Questions: None. Q-011 and Q-017 are resolved.

### NTF-006 — The system sends the attendance checkout reminder

- Classification: Automated system
- Actor: Worker
- Priority: P1
- Status: Foundation present
- Description: The checkout reminder is a required alert on every plan. It is not an email and it is not a general reminder builder.
- Source: Approved Q-017; Proposal V7 §2
- Entities: Attendance, OutboxEvent, Notification
- Components: Worker
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: ATT-006, NTF-001
- Subscription: Shown as a required alert on every plan.
- Questions: None. Q-017 is resolved.

### NTF-007 — The system delivers Professional push notifications

- Classification: External integration
- Actor: Worker
- Priority: P2
- Status: Not started
- Description: Push is sent only on the Professional plan when the user enabled it. Release 1 does not send operational email or SMS. Provider acceptance is not proof the person saw the alert.
- Source: Approved Q-003, Q-011
- Entities: NotificationDelivery, PushSubscription
- Components: Worker, push provider
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: NTF-001, SUB-014
- Subscription: Push requires Professional.
- Questions: None. Q-003 is resolved.

### NTF-008 — The system retries a failed notification delivery

- Classification: Automated system
- Actor: Worker
- Priority: P1
- Status: Not started
- Description: Transient delivery failures retry with a bounded backoff. Exhausted attempts are visible for review.
- Source: V10 §18.7, §27.3
- Entities: NotificationDelivery, ProcessedEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: NTF-007 or NTF-001
- Subscription: None
- Questions: None

### NTF-009 — The system creates default notification preferences

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: Creating a UserRole also creates one preference row per active catalogue type for that user and business. Required types are created already enabled and cannot later be turned off.
- Source: Approved Q-017; V10 §18.3
- Entities: NotificationPreference, NotificationType, UserRole
- Components: API
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004
- Subscription: None
- Questions: None. Q-017 is resolved.

## RPT — Operational dashboards

### RPT-001 — A business owner views the business dashboard

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: The owner sees attendance, supply state, faults, inspection issues, public reports, and QR replacement status for the whole business.
- Source: Proposal V7 §9
- Entities: Attendance, SupplyRequest, EquipmentFault, Inspection, PublicReport, QRLabel, QRReplacement
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: The panels appear as those records exist.
- Subscription: None
- Questions: None

### RPT-002 — A supervisor views assigned sites

- Classification: User-facing
- Actor: Assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The same operational panels as the owner dashboard, limited to sites the supervisor is responsible for.
- Source: Proposal V7 §9
- Entities: Attendance, SupplyRequest, EquipmentFault, Inspection, PublicReport, QRLabel
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SITE-005, RPT-001
- Subscription: None
- Questions: None

### RPT-003 — A cleaner views their own work

- Classification: User-facing
- Actor: Cleaner
- Priority: P1
- Status: Foundation present
- Description: The cleaner sees their assignments, attendance, supply requests, assigned inspection responses, and assigned public-report work.
- Source: Proposal V7 §1, §9
- Entities: SiteAssignment, Attendance, SupplyRequest, InspectionResponse, PublicReport
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-004
- Subscription: None
- Questions: None

### RPT-010 — An authorised user exports reports

- Classification: User-facing
- Actor: Business owner
- Priority: P3
- Status: Deferred
- Description: Deferred to Release 2. Release 1 dashboards stay on screen. No CSV, Excel, or PDF export.
- Source: Approved Q-019
- Entities: Attendance, SupplyRequest, EquipmentFault, Inspection, PublicReport
- Components: None in Release 1
- Database role: app_reporting
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: RPT-001
- Subscription: None
- Questions: None. Q-019 is resolved.

## ADM — Audit review and deferred platform administration

### ADM-001 — A platform administrator views registered businesses

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred. No administrator identity exists, and a cross-tenant read is not safe on the six database roles.
- Source: V10 §27.4
- Entities: Business
- Components: None until Q-010
- Database role: Not app_api and not the bootstrap superuser
- Tenant context: Cross-tenant. No approved context exists.
- Dependencies: Q-010
- Subscription: None
- Questions: Q-010

### ADM-002 — A platform administrator views subscription information

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred with ADM-001. Stripe Dashboard is the operator view until an in-product actor is approved.
- Source: V10 §27.6
- Entities: Subscription
- Components: Stripe Dashboard
- Database role: None
- Tenant context: Cross-tenant.
- Dependencies: Q-010
- Subscription: None
- Questions: Q-010

### ADM-003 — A platform administrator manages subscription plans

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred. Plans are a PostgreSQL enum, not editable rows.
- Source: V10 §27.6
- Entities: Subscription
- Components: None
- Database role: None
- Tenant context: Not applicable.
- Dependencies: Q-010, Q-002
- Subscription: None
- Questions: Q-010

### ADM-004 — A platform administrator manages plan features

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred. The only written plan differences are notification channels. There is no feature table.
- Source: V10 §18.4
- Entities: None
- Components: None
- Database role: None
- Tenant context: Not applicable.
- Dependencies: Q-011
- Subscription: None
- Questions: Q-011

### ADM-005 — A platform administrator manages tenant feature overrides

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred. No override entity exists, and none is described in Version 10.
- Source: Candidate backlog only
- Entities: None
- Components: None
- Database role: None
- Tenant context: Not applicable.
- Dependencies: Q-011
- Subscription: None
- Questions: Q-011

### ADM-006 — A platform administrator suspends a business

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred. Owner deactivation is BUS-007. A platform suspend has no actor.
- Source: V10 §27.4
- Entities: Business
- Components: None until Q-010
- Database role: None
- Tenant context: Cross-tenant.
- Dependencies: Q-010
- Subscription: None
- Questions: Q-010

### ADM-007 — A platform administrator reactivates a business

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Deferred with ADM-006.
- Source: V10 §27.4
- Entities: Business
- Components: None until Q-010
- Database role: None
- Tenant context: Cross-tenant.
- Dependencies: ADM-006
- Subscription: None
- Questions: Q-010

### ADM-009 — A business owner reviews their audit history

- Classification: User-facing
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: The owner reads AuditEvent rows for their own business. Rows cannot be updated or deleted by the API role.
- Source: V10 §11.3, §27.4
- Entities: AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SEC-005
- Subscription: None
- Questions: None

### ADM-010 — A platform operator reviews audit records across businesses

- Classification: User-facing
- Actor: Platform administrator
- Priority: P3
- Status: Deferred
- Description: Split from ADM-009 and deferred. A cross-tenant audit view needs the decision in Q-010.
- Source: V10 §27.4
- Entities: AuditEvent
- Components: None until Q-010
- Database role: None
- Tenant context: Cross-tenant.
- Dependencies: Q-010
- Subscription: None
- Questions: Q-010

## SEC — Security and privacy

### SEC-001 — The system checks staff authorisation on every request

- Classification: Cross-cutting security
- Actor: System
- Priority: P0
- Status: Not started
- Description: Every protected action derives the user, active business, and active role from the server session. It then checks that the role is still active, the business is active, the subscription allows the operation, and the entitlement service allows the feature. Tests must show that app_api permission is not enough for an action the staff role cannot perform inside their own business.
- Source: Approved Q-006, Q-011, Q-018; V10 §27.4
- Entities: UserRole, Business, Subscription
- Components: API
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: AUTH-012, SUB-014
- Subscription: Operational routes require an active subscription.
- Questions: None. Q-018 is resolved.

### SEC-002 — The system sets verified business context

- Classification: Cross-cutting security
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: After the membership and subscription checks, the API calls withBusinessContext. Row-level security isolates the business. It does not apply staff role, site, participant, or entitlement rules.
- Source: Approved Q-018; packages/database/src/business-context.ts
- Entities: All business-scoped models
- Components: Database package, API, worker
- Database role: app_api, app_worker, app_reporting
- Tenant context: This story is the context requirement.
- Dependencies: TEC-002, SEC-001
- Subscription: None
- Questions: None. Q-018 is resolved.

### SEC-003 — The system prevents cross-tenant data access

- Classification: Cross-cutting security
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: Row-level security returns no rows and rejects writes when the business context is missing or different. Application checks still apply inside the business.
- Source: docs/DATABASE_RLS.md
- Entities: Business-scoped tables
- Components: PostgreSQL RLS
- Database role: app_api, app_worker, app_reporting
- Tenant context: Fail closed without context.
- Dependencies: SEC-002
- Subscription: None
- Questions: None

### SEC-004 — The system keeps database role boundaries

- Classification: Cross-cutting security
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: Runtime processes use only their login. Migrations use app_migrator. The bootstrap superuser is not an application connection.
- Source: docs/DATABASE_SECURITY.md; V10 §27.4
- Entities: All models
- Components: API, worker, public endpoint, Prisma CLI
- Database role: The six application roles, used separately
- Tenant context: Depends on the process.
- Dependencies: TEC-002
- Subscription: None
- Questions: None

### SEC-005 — The system records auditable business actions

- Classification: Cross-cutting security
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: Specified actions insert AuditEvent in the same transaction as the change. Runtime roles cannot update, delete, or truncate those rows.
- Source: V10 §11.3; prisma/rls/protect-audit-event.sql
- Entities: AuditEvent
- Components: API
- Database role: app_api insert and select; no update or delete
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SEC-002
- Subscription: None
- Questions: None

### SEC-006 — The system stores files privately

- Classification: Cross-cutting security
- Actor: System
- Priority: P1
- Status: Not started
- Description: Metadata is an Attachment row. Bytes go to a private Azure Blob container. The browser receives a short-lived upload authorisation for one parent and cannot choose the business, the path, or the container. An upload authorisation lasts `UPLOAD_AUTHORISATION_SECONDS` (600) and cannot be reused after that. A download authorisation lasts `DOWNLOAD_AUTHORISATION_SECONDS` (300). The backend checks the file bytes, not the browser's extension or MIME type, against JPEG, PNG, and WebP, and against `ATTACHMENT_MAX_BYTES`. Those three formats are TypeScript constants. Adding another format is a reviewed security change. The object stays unavailable until finalisation passes. The stored object is the client-prepared photograph, not the untouched camera file. Version 10 still requires a WebP thumbnail after validation. Client-side preparation does not remove that thumbnail. The worker does not recompress the stored original as a routine step. It validates, rejects a decoded image above `IMAGE_MAX_DECODED_PIXELS` (24000000), writes `thumbnail.webp`, and marks the attachment AVAILABLE only then. Direct calls cannot skip these checks. A public photograph also requires the signed upload token from Q-028 before the restricted function runs. The SAS for that attachment expires no later than the token. Public uploads use the narrower PUB-003 path. Production storage access uses managed identity. Local Azurite may use a development account key that production configuration rejects.
- Source: Approved Q-020, Q-023, Q-025, Q-026, Q-028; V10 §27.2
- Entities: Attachment, OutboxEvent
- Components: API, worker, blob storage, PWA
- Database role: app_api, app_worker, and the restricted public path for PUB-003
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SYS-001, SEC-011
- Subscription: None
- Questions: None. Q-023, Q-025, and Q-026 are resolved.

### SEC-007 — A user requests access to their personal information

- Classification: User-facing
- Actor: Staff user
- Priority: P3
- Status: Deferred
- Description: Deferred as a self-serve feature. Release 1 has no in-product export. An authorised operator procedure is PRV-004 and is a production-launch requirement. Accepting a privacy notice is not a substitute for that procedure.
- Source: Approved Q-012, Q-024
- Entities: User
- Components: None in Release 1
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: PRV-004
- Subscription: None
- Questions: None. Q-024 is resolved at release scope. Self-serve export stays deferred.

### SEC-008 — A business owner requests a business data export

- Classification: User-facing
- Actor: Business owner
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 does not provide self-serve business export or deletion. An operator request is PRV-004 and must not grant cross-tenant access.
- Source: Approved Q-012, Q-024
- Entities: Business
- Components: None in Release 1
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: PRV-004
- Subscription: None
- Questions: None. Q-024 is resolved at release scope.

### SEC-009 — A user requests account deletion

- Classification: User-facing
- Actor: Staff user
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 deactivates a role or a business and retains operational history. Deactivating one business role does not delete or anonymise the global User while another business membership remains. No cascade delete of operational rows is approved.
- Source: Approved Q-012, Q-024
- Entities: User, UserRole
- Components: None in Release 1
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: PRV-003, PRV-004
- Subscription: None
- Questions: None. Q-024 is resolved at release scope. Automated deletion stays deferred.

### SEC-010 — The system enforces a retention and deletion policy

- Classification: Cross-cutting security
- Actor: System
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 does not add general automated deletion of personal or operational history. Version 10 section 28 also forbids deletion merely because a row is old, and its archive ages are illustrative, not approved retention periods. This deferral is not permission to keep personal information forever. The retention policy is PRV-003 and must exist before production. A future enforcement job must be tenant-scoped, idempotent, auditable, able to skip a legal hold, and must clean matching blobs and respect backups. Expired account tokens, pending uploads, and orphan blobs are technical housekeeping under AUTH-013 and SYS-006, not this story.
- Source: Approved Q-012, Q-024; V10 §28
- Entities: Operational history tables
- Components: None in Release 1
- Database role: app_worker
- Tenant context: Not approved for personal-data disposal.
- Dependencies: PRV-003
- Subscription: None
- Questions: None. Q-024 is resolved at release scope. The periods themselves remain for legal review under PRV-003.

### SEC-011 — The PWA prepares a photograph before upload

- Classification: Cross-cutting security
- Actor: Person taking the photograph
- Priority: P1
- Status: Not started
- Description: Before a public report, equipment fault, inspection, or inspection response uploads a photograph, the PWA limits the longest side to `IMAGE_OUTPUT_MAX_EDGE_PX` (1920), writes WebP at `IMAGE_OUTPUT_WEBP_QUALITY_PERCENT` (80), keeps the aspect ratio, applies orientation, and does not enlarge a smaller image. It removes GPS and other unnecessary EXIF data. If the result exceeds 5 MiB, it retries once at `IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT` (70). If that still exceeds 5 MiB, or preparation fails, it does not upload the untouched camera file and tells the user to retry or choose another photograph. Low-memory phones decode at a reduced size where the browser allows it. The stored blob is this prepared photograph, not the camera original. The API gives the PWA only these non-secret numbers. The backend still rejects a decoded image above `IMAGE_MAX_DECODED_PIXELS` (24000000).
- Source: Approved Q-023, Q-025
- Entities: Attachment
- Components: PWA
- Database role: None. The browser does not use a database login.
- Tenant context: None. The upload authorisation is issued by the API for one parent.
- Dependencies: TEC-004
- Subscription: None
- Questions: None. Q-025 is resolved.

## PRV — Production privacy readiness

These stories are launch requirements. They are not ordinary data-entry screens. Automated deletion stays in the deferred SEC stories.

### PRV-001 — Assess Australian privacy obligations before launch

- Classification: Non-functional
- Actor: Operator
- Priority: P1
- Status: Not started
- Description: Before production, review whether the Privacy Act 1988 (Cth) and the Australian Privacy Principles apply. Do not treat a small-business exception as established. Use Office of the Australian Information Commissioner guidance. APP 11, security of personal information and destruction or de-identification when it is no longer required, is a design obligation even if a lawyer later finds the Act does not compel it. Legal review is required. This story does not decide the legal outcome.
- Source: Approved Q-024
- Entities: None
- Components: Production launch checklist
- Database role: None
- Tenant context: Not applicable.
- Dependencies: None
- Subscription: None
- Questions: None. Q-024 is resolved at release scope. The legal conclusion is still outstanding.

### PRV-002 — Publish the privacy policy and collection notices

- Classification: Non-functional
- Actor: Operator
- Priority: P1
- Status: Not started
- Description: Publish a privacy policy before production. It covers the categories collected, why they are collected, owners, employees, and public reporters, attendance, photographs, messages, authentication data, storage, Stripe, Azure, and the email provider, overseas disclosure, access and correction, complaints, retention and disposal, and a privacy contact. Registration and the public report form show a collection notice. Accepting the notice does not by itself meet the Privacy Principles.
- Source: Approved Q-024
- Entities: None
- Components: PWA, public form, published policy
- Database role: None
- Tenant context: Not applicable.
- Dependencies: PRV-001, PRV-003
- Subscription: None
- Questions: None. Q-024 is resolved at release scope.

### PRV-003 — Approve an internal data retention policy

- Classification: Non-functional
- Actor: Operator
- Priority: P1
- Status: Not started
- Description: Write and approve an internal retention policy before production. For each category, record the purpose, any legal or contractual duty, the period, what starts the clock, whether the action is deletion, anonymisation, or de-identification, whether history must stay, who approves disposal, how disposal is audited, legal-hold exceptions, and how backups and restores are handled. Categories include accounts, memberships, invitations, account tokens, sessions, security logs, attendance, assignments, public reports and reporter contacts, faults, inspections, supply requests, messages, photographs, notifications, audit events, background jobs, inactive businesses, database backups, and blob versions or soft-deleted objects. Version 10's approved technical periods stay: published outbox events initially 30 days, processed identifiers at least 90 days. Section 28 archive ages are illustrative and are not copied in as retention periods. No other period is invented here.
- Source: Approved Q-024; V10 §27.3, §28
- Entities: None until a later enforcement design
- Components: Controlled documentation
- Database role: None
- Tenant context: Disposal must not delete a global User who still belongs to another business, and must not cascade operational history.
- Dependencies: PRV-001
- Subscription: None
- Questions: None for the current build. The owner postponed this policy on 6 December 2026. It remains required before production, and the periods still need a legal review when that work starts.

### PRV-004 — Handle a privacy request through an authorised operator

- Classification: Non-functional
- Actor: Authorised operator
- Priority: P1
- Status: Not started
- Description: Before production, write the procedure for access, correction, and, where the policy allows, deletion or de-identification. The procedure is not a self-serve screen and does not give an operator unrestricted cross-tenant browsing. A request about one business does not expose another business. Role deactivation is not account deletion.
- Source: Approved Q-012, Q-024
- Entities: User, business-scoped history
- Components: Operator procedure
- Database role: None in the product. No seventh PostgreSQL role is created.
- Tenant context: The procedure names the business. It does not bypass row-level security with the bootstrap superuser as an application login.
- Dependencies: PRV-002, PRV-003
- Subscription: None
- Questions: None. Q-024 is resolved at release scope.

## SYS — Background processing and operations

### SYS-001 — The system queues work in the outbox

- Classification: Automated system
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: The business transaction inserts OutboxEvent with a unique deduplication key. A publisher forwards it to Service Bus after commit.
- Source: V10 §19, §27.3
- Entities: OutboxEvent
- Components: API, outbox publisher
- Database role: app_api, app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: SEC-002
- Subscription: None
- Questions: None

### SYS-002 — A worker processes one business at a time

- Classification: Automated system
- Actor: Worker
- Priority: P0
- Status: Not started
- Description: The worker connects as app_worker, reads the business id from the job, and opens withBusinessContext for that business only.
- Source: V10 §27.3, §27.4
- Entities: OutboxEvent, ProcessedEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: TEC-002, SYS-001
- Subscription: None
- Questions: None

### SYS-003 — The system retries a recoverable job

- Classification: Automated system
- Actor: Worker
- Priority: P1
- Status: Not started
- Description: Transient failures use bounded backoff and jitter. The attempt count and a sanitized error are stored.
- Source: V10 §27.3
- Entities: OutboxEvent, NotificationDelivery
- Components: Worker, Service Bus
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: SYS-002
- Subscription: None
- Questions: None

### SYS-004 — The system prevents duplicate job effects

- Classification: Automated system
- Actor: System
- Priority: P0
- Status: Foundation present
- Description: A handler writes its business effect and a ProcessedEvent row in one transaction. A repeated event id for that handler does nothing.
- Source: V10 §27.3
- Entities: ProcessedEvent, OutboxEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: SYS-002
- Subscription: None
- Questions: None

### SYS-005 — The system records exhausted jobs

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Not started
- Description: Permanent failures and exhausted retries go to the dead-letter queue and remain inspectable. Replay uses the same logical event id.
- Source: V10 §27.3
- Entities: OutboxEvent, ProcessedEvent
- Components: Worker, Service Bus
- Database role: app_worker
- Tenant context: Required. The worker sets the business id from the trusted job.
- Dependencies: SYS-003
- Subscription: None
- Questions: None

### SYS-006 — The system runs approved maintenance jobs

- Classification: Automated system
- Actor: Worker
- Priority: P1
- Status: Not started
- Description: Release 1 maintenance expires a pending upload after `PENDING_UPLOAD_SECONDS` (86400) and deletes an orphan blob only after `ORPHAN_BLOB_GRACE_SECONDS` (86400). An upload authorisation lasts `UPLOAD_AUTHORISATION_SECONDS` (600) and cannot be reused after that. A download authorisation lasts `DOWNLOAD_AUTHORISATION_SECONDS` (300). Cleanup must not delete an AVAILABLE attachment or a pending upload that is still inside its window. The job is idempotent and safe to retry. Published outbox events stay 30 days and processed identifiers at least 90 days. This is not personal-data deletion. Platform rows with a null business id need a reviewed claim function. Blobs stay in the private container.
- Source: V10 §27.2, §27.3; Approved Q-024
- Entities: Attachment, OutboxEvent, ProcessedEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Tenant jobs use context. Null-business jobs need the missing claim function.
- Dependencies: SYS-002
- Subscription: None
- Questions: None. Q-026 is resolved.

### SYS-007 — The platform uses managed database backups

- Classification: Non-functional
- Actor: Operator
- Priority: P1
- Status: Not started
- Description: Azure provides automated backups. The application does not implement its own backup job in Release 1.
- Source: V10 §27, §28
- Entities: Operational database
- Components: Azure Database for PostgreSQL
- Database role: None in the application
- Tenant context: Not an application context.
- Dependencies: Production hosting
- Subscription: None
- Questions: None

### SYS-008 — An operator rehearses restore

- Classification: Non-functional
- Actor: Operator
- Priority: P1
- Status: Not started
- Description: Restore is an operational rehearsal from the managed backup, not an in-app screen.
- Source: V10 §29
- Entities: Operational database
- Components: Azure operations
- Database role: None in the application
- Tenant context: Not an application context.
- Dependencies: SYS-007
- Subscription: None
- Questions: None

### SYS-009 — The system exposes health checks

- Classification: Non-functional
- Actor: Operator
- Priority: P1
- Status: Not started
- Description: API, worker, and database health can be checked without reading tenant rows.
- Source: V10 §27, §29
- Entities: None
- Components: API, worker
- Database role: None for the health probe
- Tenant context: None. These tables are not business-scoped.
- Dependencies: TEC-003
- Subscription: None
- Questions: None

## TEC — Technical enablers

### TEC-001 — Enforce the Version 10 constraints the migration does not yet have

- Classification: Technical enabler
- Actor: System
- Priority: P0
- Status: Not started
- Description: Add the missing partial unique indexes, check constraints, composite foreign keys, case-insensitive email uniqueness, and attendance immutability. This is a later reviewed migration.
- Source: V10 §27.5; docs/DATABASE_IMPLEMENTATION.md Stage 4
- Entities: Attendance, InspectionTemplate, ConversationParticipant, User, QRReplacement, PublicReport, EquipmentFault
- Components: Database migration
- Database role: app_migrator
- Tenant context: DDL is not row-filtered.
- Dependencies: None
- Subscription: None
- Questions: None

### TEC-002 — Give each runtime process its own database login

- Classification: Technical enabler
- Actor: System
- Priority: P0
- Status: Not started
- Description: The API, worker, public-report endpoint, and reporting process each have a pool. They do not share getPrismaClient() across logins.
- Source: packages/database/src/client.ts; V10 §27
- Entities: All models
- Components: API, worker, public endpoint, reporting
- Database role: app_api, app_worker, app_public_report, app_reporting
- Tenant context: Each process sets context only for its own work.
- Dependencies: TEC-003
- Subscription: None
- Questions: None

### TEC-003 — Add the API, worker, and PWA shells

- Classification: Technical enabler
- Actor: System
- Priority: P0
- Status: Not started
- Description: Create the three application packages in the monorepo with health and configuration only. No feature screens are part of this story.
- Source: V10 §27; apps/README.md
- Entities: None
- Components: API, worker, PWA
- Database role: Configured but unused until TEC-002
- Tenant context: None. These tables are not business-scoped.
- Dependencies: None
- Subscription: None
- Questions: None

### TEC-004 — Validate server configuration at startup

- Classification: Technical enabler
- Actor: System
- Priority: P0
- Status: Not started
- Description: The API and the worker load one server configuration and refuse to start when a required value is missing, not a number, out of range, or unsafe for that environment. `APP_ENV=development` accepts only a Stripe test key. `APP_ENV=production` accepts only a Stripe live key and a different set of price ids from the sandbox. Token lifetimes are positive whole seconds. Attachment limits are positive whole bytes and `PHOTO_MAX_ATTACHMENTS` from 1 to 3. The approved value is 3. Image formats are not environment variables. `UPLOAD_TOKEN_SIGNING_KEY` is required before public photograph upload and is never sent to the PWA. The PWA receives no secret and no database URL. `@cleaning-platform/billing` already checks that a Stripe secret and price ids are present. It does not yet reject a test key in production or a live key in development. Do not add a second parser for the same variables, and do not add a new package while the API shell can own this check and call the billing reader for the Stripe subset. User preferences stay in PostgreSQL. Retention policy stays in controlled documents until SEC-010 is scheduled.
- Source: Approved Q-021, Q-022, Q-023; V10 §27
- Entities: None
- Components: API, worker
- Database role: None for the check itself
- Tenant context: None. These tables are not business-scoped.
- Dependencies: TEC-003
- Subscription: None
- Questions: None. Q-025 and Q-026 numbers are included in the same startup check.

