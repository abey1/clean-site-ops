# Refined user stories (proposed)

Status: proposed backlog updated with product-owner decisions Q-001 through Q-020. This is not an instruction to implement.

156 stories after the product-owner decisions. AUTH-013 was added for account-token invalidation. Identifiers retired earlier are still not reused.

Q-001 through Q-021 are resolved. Remaining questions are Q-022 through Q-024.

Staff roles are Business Owner, Supervisor, Receptionist, and Cleaner. Database logins are named separately. Tenant context means `app.business_id` inside `withBusinessContext()` unless a story says otherwise.

Implementation status: **Foundation present** means the Prisma model and table exist and no application behaviour exists. **Not started** means even that foundation is absent or the work is purely application. **Blocked** means a question in `OPEN_REQUIREMENTS_QUESTIONS.md` changes the design. **Deferred** means the story stays visible and is not scheduled.

## AUTH — Authentication and account access

### AUTH-001 — A prospective owner registers an account

- Classification: User-facing
- Actor: Prospective owner or invited person
- Priority: P0
- Status: Foundation present
- Description: Owner onboarding creates a User and password hash before any business exists. An invitee still sets a password through the invitation. There is no open registration for arbitrary staff.
- Source: Approved Q-001; V10 §3.1, §16
- Entities: User
- Components: API, PWA
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: TEC-003, AUTH-013
- Subscription: None
- Questions: None. Q-001 and Q-013 are resolved.

### AUTH-002 — A user verifies their email address

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: A single-use hashed email-verification token sets emailVerifiedAt. Invitation acceptance still requires the verified email to match invitedEmail. The token table is not in the current schema.
- Source: Approved Q-013; V10 §3.1, §16.1
- Entities: User, AccountToken (required later)
- Components: API, email provider
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-001, AUTH-013, Q-022
- Subscription: None
- Questions: Q-022

### AUTH-003 — A user requests a new email verification link

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: Resend sends another account email and invalidates the previous unused verification token. This is not the staff-invitation resend in EMP-005.
- Source: Approved Q-013; V10 §16.1
- Entities: User, AccountToken (required later)
- Components: API, email provider
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-002
- Subscription: None
- Questions: Q-022

### AUTH-004 — A user logs in and selects an eligible business role

- Classification: User-facing
- Actor: Staff user
- Priority: P0
- Status: Foundation present
- Description: The API checks the password hash, then the global account status, then each membership's business status and subscription. The user selects an eligible business and role. An inactive subscription blocks employees with the message that the business owner must restore access. Another active business remains available. Owners of an inactive business still reach billing management. Concurrent logins serialize on the user and share one AuthSession.
- Source: Approved Q-005, Q-006; V10 §27.1
- Entities: User, UserRole, Business, Subscription, AuthSession
- Components: API, PWA
- Database role: app_api
- Tenant context: No business context until the user selects an eligible membership. Billing routes for the owner use that business context.
- Dependencies: TEC-003, SUB-014
- Subscription: Operational access requires Subscription.status active.
- Questions: None. Q-005 and Q-006 are resolved.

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
- Description: Forgot Password sends a single-use reset link to the account email. The response does not reveal whether the email exists. Requests are rate-limited. Only the token hash is stored.
- Source: Approved Q-013; V10 §3.1, §24
- Entities: User, AccountToken (required later)
- Components: API, email provider
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-013, Q-022
- Subscription: None
- Questions: Q-022

### AUTH-008 — A user resets a password with a single-use token

- Classification: User-facing
- Actor: Account holder
- Priority: P0
- Status: Not started
- Description: A valid unexpired token replaces passwordHash, marks the token used, and revokes the current AuthSession so every browser must sign in again.
- Source: Approved Q-013; V10 §27.1
- Entities: User, AuthSession, AccountToken (required later)
- Components: API, PWA
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: AUTH-007, AUTH-013
- Subscription: None
- Questions: Q-022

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
- Description: Every protected operation checks the live session, global account status, the active UserRole, and subscription eligibility. A deactivated role cannot keep working on an old token.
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
- Description: Email-verification and password-reset tokens are random, hashed, single-use, and purpose-specific. A used, expired, or replaced token cannot be reused. Raw tokens are never stored or logged.
- Source: Approved Q-013
- Entities: AccountToken (required later), User
- Components: API
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: Q-022
- Subscription: None
- Questions: Q-022

## BUS — Business onboarding

### BUS-001 — An owner opens a business

- Classification: User-facing
- Actor: Verified business owner
- Priority: P1
- Status: Foundation present
- Description: After email verification, the collected business details are saved in one transaction: a new business id, Business, the owner UserRole, BusinessOwnerProfile, and one Subscription in status incomplete. A retry resumes that business instead of creating another. Stripe is not inside the transaction.
- Source: Approved Q-001; V10 §4, §27.6
- Entities: User, Business, UserRole, BusinessOwnerProfile, Subscription
- Components: API, PWA
- Database role: app_api
- Tenant context: The new business id is set in the same transaction before the inserts.
- Dependencies: AUTH-002, SUB-001
- Subscription: Operational access waits for SUB-005.
- Questions: None. Q-001 is resolved.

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
- Dependencies: Q-021
- Subscription: Displays the three plans.
- Questions: Q-021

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
- Questions: Q-021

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
- Questions: Q-021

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
- Questions: Q-021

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
- Questions: Q-021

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
- Questions: Q-021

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
- Description: A new person sets a password. An existing person signs in with the matching verified email. Acceptance creates the UserRole and profile for a role that person does not already hold in that business. It does not turn a deactivated role back on. That is EMP-010. It does not insert a second row for the same user, business, and role.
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
- Description: An invitation is only for a role this person does not already hold in the business. The owner either deactivates the current role and invites a different role, or leaves the current role active and invites an additional role. The existing User is reused. The current role row is not overwritten. Turning an existing role back on does not use an invitation.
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
- Description: The owner deactivates one UserRole of another person in this business by setting UserRole.deactivatedAt. The row stays. Other roles in this business and memberships in other businesses stay as they are. The global account is not suspended. The role loses permission on the next request. The owner role cannot be deactivated here. Turning it back on is EMP-010 and does not send an invitation.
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
- Description: The owner clears UserRole.deactivatedAt for a role that person already holds in this business. No invitation is sent. The same row becomes active again and a duplicate row is not created. A role the person has never held still requires an invitation through EMP-008.
- Source: Approved Q-007, corrected by the product owner on 6 December 2026
- Entities: UserRole, AuditEvent
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EMP-009
- Subscription: None
- Questions: None. Q-007 is resolved.

## SITE — Sites, assignments, and site QR labels

### SITE-001 — An authorised user creates a site

- Classification: User-facing
- Actor: Business owner or supervisor
- Priority: P1
- Status: Foundation present
- Description: The user creates a Site in their business with address, time zone, and status. A supervisor remains limited to authorised sites afterwards.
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
- Actor: Business owner or assigned supervisor
- Priority: P1
- Status: Foundation present
- Description: The owner sees every site in the business. A supervisor sees assigned sites only.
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
- Actor: Business owner
- Priority: P1
- Status: Foundation present
- Description: Site.supervisorId points at one supervisor who already has a supervisor profile in the business.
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
- Description: Every active physical copy for a site shares one token hash. Additional copies are additional QRLabel rows with that same hash. The current schema does not enforce the shared identity.
- Source: Approved Q-004; V10 §6, §27.6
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
- Description: Replacement creates one new shared identity. The old identity stays active until the supervisor confirms that every registered physical copy has been replaced. Confirmation activates the new identity and retires the old one in one transaction.
- Source: Approved Q-004; V10 §26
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
- Description: An active shared site identity plus a valid assignment opens check-in. The server records the time and snapshots the expected duration. One open attendance exists per cleaner.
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
- Description: An active shared site identity opens a page with staff login and one cleaning-report form. The page states it is not an emergency service.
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
- Description: The person submits one form. The backend creates the report first, then issues a short-lived upload scoped to that new report id. A failed upload keeps the report and allows a retry. The shared QR token cannot authorise uploads to other reports.
- Source: Approved Q-020; V10 §27.2
- Entities: PublicReport, Attachment
- Components: Public API, blob storage, worker
- Database role: app_public_report, app_worker
- Tenant context: A later restricted function checks the new report and its QR identity. The public role still cannot select business or site rows.
- Dependencies: PUB-002, SEC-006, Q-023
- Subscription: None
- Questions: Q-023

### PUB-004 — The system resolves one site from a shared QR token

- Classification: Automated system
- Actor: System
- Priority: P1
- Status: Foundation present
- Description: submit_public_report must treat many active QRLabel rows with the same token hash as one site and one business. The current function rejects that case because it requires exactly one matching row. The caller still cannot pass a business id.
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
- Description: The cleaner can move work to IN_PROGRESS and add completion notes or a photo. They do not dismiss the report.
- Source: Proposal V7 §6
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
- Description: A signed-in cleaner creates an EquipmentFault as PENDING without scanning a site QR. A photo is optional.
- Source: Proposal V7 §4
- Entities: EquipmentFault, Attachment
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: EQP-001, SEC-006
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
- Priority: P1
- Status: Not started
- Description: The file uses the private attachment pipeline and is visible only to conversation participants.
- Source: V10 §27.2
- Entities: Message, Attachment
- Components: API, blob storage, worker
- Database role: app_api, app_worker
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: MSG-004, SEC-006
- Subscription: None
- Questions: None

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
- Description: Photos attach to the inspection or item through the private file pipeline.
- Source: V10 §27.2; Proposal V7 §5
- Entities: Inspection, Attachment
- Components: API, blob storage, worker
- Database role: app_api, app_worker
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-004, SEC-006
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
- Description: The cleaner adds a new InspectionResponse. A later review that needs more work creates another response. Earlier responses stay.
- Source: V10 §26; Proposal V7 §5
- Entities: InspectionResponse, Attachment
- Components: API, PWA
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: QLT-007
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
- Description: Metadata is an Attachment row. Bytes go to private blob storage through a short-lived upload for one parent. The worker validates type and size, then thumbnails. Public uploads use the narrower PUB-003 path. Orphan blobs are cleaned up by SYS-006.
- Source: Approved Q-020; V10 §27.2
- Entities: Attachment, OutboxEvent
- Components: API, worker, blob storage
- Database role: app_api, app_worker, and the restricted public path for PUB-003
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: SYS-001, Q-023
- Subscription: None
- Questions: Q-023

### SEC-007 — A user requests access to their personal information

- Classification: User-facing
- Actor: Staff user
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 has no self-serve export. A real privacy request is an operator procedure until a retention policy is approved.
- Source: Approved Q-012
- Entities: User
- Components: None in Release 1
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: Q-024
- Subscription: None
- Questions: Q-024

### SEC-008 — A business owner requests a business data export

- Classification: User-facing
- Actor: Business owner
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 does not provide self-serve business export or deletion.
- Source: Approved Q-012
- Entities: Business
- Components: None in Release 1
- Database role: app_api
- Tenant context: Required. Membership is checked, then withBusinessContext.
- Dependencies: Q-024
- Subscription: None
- Questions: Q-024

### SEC-009 — A user requests account deletion

- Classification: User-facing
- Actor: Staff user
- Priority: P3
- Status: Deferred
- Description: Deferred. Release 1 deactivates access and retains operational history.
- Source: Approved Q-012
- Entities: User, UserRole
- Components: None in Release 1
- Database role: app_api
- Tenant context: None. These tables are not business-scoped.
- Dependencies: Q-024
- Subscription: None
- Questions: Q-024

### SEC-010 — The system enforces a retention and deletion policy

- Classification: Cross-cutting security
- Actor: System
- Priority: P3
- Status: Deferred
- Description: Deferred. No age-based deletion is approved. This decision is not permission to keep personal data forever.
- Source: Approved Q-012; V10 §28
- Entities: Operational history tables
- Components: None in Release 1
- Database role: app_worker
- Tenant context: Not approved.
- Dependencies: Q-024
- Subscription: None
- Questions: Q-024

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
- Description: Release 1 maintenance is expired upload cleanup, orphan-blob cleanup, and outbox retention. Platform rows with a null business id need a reviewed claim function.
- Source: V10 §27.2, §27.3
- Entities: Attachment, OutboxEvent
- Components: Worker
- Database role: app_worker
- Tenant context: Tenant jobs use context. Null-business jobs need the missing claim function.
- Dependencies: SYS-002
- Subscription: None
- Questions: None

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

