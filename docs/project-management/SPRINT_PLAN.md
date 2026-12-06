# Sprint plan

Solo development with Cursor. Each sprint is two weeks and 40 available hours. Twenty percent is reserved for testing, debugging, and unexpected work, so the planned work is at most 32 hours.

Story points are 1, 2, 3, 5, 8, and 13. One point is two planned hours: 1 = 2h, 2 = 4h, 3 = 6h, 5 = 10h, 8 = 16h, and 13 = 26h. A sprint stays at or below 16 points. No sprint in this plan uses 13.

Release 1 is 476 points and 952 planned hours across 33 sprints. The reserve is outside those hours.

## Definition of Done

- The acceptance criteria in the story are exercised through the API and the screen or job that uses them.
- A tenant story includes a negative check: another business, a deactivated role, or an inactive subscription cannot use it.
- Secrets, database URLs, and the signing key stay on the server.
- A new migration is applied with the existing migrate and role-provision commands. `prisma db push` and `prisma migrate reset` are not used.
- Foundation present is not treated as Done.

## Capacity

| Sprint | Name | Stories | Points | Hours |
| --- | --- | --- | --- | --- |
| 01 | Foundations | 4 | 16 | 32 |
| 02 | Sign in | 5 | 16 | 32 |
| 03 | Password reset and request guards | 4 | 16 | 32 |
| 04 | Password change and tenant context | 6 | 16 | 32 |
| 05 | Owner registration | 5 | 16 | 32 |
| 06 | Reliable background work | 4 | 14 | 28 |
| 07 | Checkout and activation | 4 | 16 | 32 |
| 08 | Billing changes | 6 | 16 | 32 |
| 09 | Plan changes and job recovery | 6 | 16 | 32 |
| 10 | Cleaner invitation | 5 | 16 | 32 |
| 11 | Roles and restoration | 5 | 15 | 30 |
| 12 | Sites | 6 | 15 | 30 |
| 13 | Shift schedules | 4 | 13 | 26 |
| 14 | Assignments and active QR | 4 | 12 | 24 |
| 15 | QR replacement and public resolution | 3 | 13 | 26 |
| 16 | Attendance check-in | 3 | 16 | 32 |
| 17 | Attendance history | 4 | 12 | 24 |
| 18 | Text public reports | 5 | 16 | 32 |
| 19 | Report decisions and photograph preparation | 3 | 11 | 22 |
| 20 | Private photographs | 2 | 13 | 26 |
| 21 | Completion photographs and equipment | 5 | 14 | 28 |
| 22 | Equipment faults | 4 | 13 | 26 |
| 23 | Supplies | 6 | 15 | 30 |
| 24 | Inspection templates | 4 | 16 | 32 |
| 25 | Inspection responses | 5 | 16 | 32 |
| 26 | Direct messages | 5 | 15 | 30 |
| 27 | Group messages and history | 6 | 15 | 30 |
| 28 | Notification centre | 5 | 15 | 30 |
| 29 | Push and preferences | 4 | 13 | 26 |
| 30 | Business profile and dashboards | 4 | 16 | 32 |
| 31 | Operations and backups | 4 | 14 | 28 |
| 32 | Privacy assessment and retention | 2 | 10 | 20 |
| 33 | Privacy notices and operator procedure | 2 | 10 | 20 |

## Sprint 01 — Foundations

Objective: A solo developer can run the API, worker, and PWA locally, each with its own database login, and see a health check.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. The applied migrations stay as they are.

Ordered stories:

1. TEC-003 — Add the API, worker, and PWA shells (8 points, 16 hours)
2. TEC-002 — Give each runtime process its own database login (3 points, 6 hours)
3. TEC-004 — Validate server configuration at startup (3 points, 6 hours)
4. SYS-009 — The system exposes health checks (2 points, 4 hours)

Expected deliverable: A solo developer can run the API, worker, and PWA locally, each with its own database login, and see a health check.

Testing and acceptance: Start each process. Confirm the API uses app_api, the worker uses app_worker, and neither process can use the public-report login. A missing required setting stops startup. The health check does not open a tenant screen.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 02 — Sign in

Objective: A person who already has an active membership can sign in, refresh, and log out. A matching password with no active membership stops.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. AccountToken and UserRole.deactivatedAt are already applied.

Ordered stories:

1. AUTH-013 — The system invalidates used or expired account tokens (2 points, 4 hours)
2. SUB-014 — The system evaluates subscription entitlements (5 points, 10 hours)
3. AUTH-004 — A user logs in and selects an eligible business role (5 points, 10 hours)
4. AUTH-005 — A user logs out (2 points, 4 hours)
5. AUTH-006 — The system refreshes an authenticated session (2 points, 4 hours)

Expected deliverable: A person who already has an active membership can sign in, refresh, and log out. A matching password with no active membership stops.

Testing and acceptance: Seed one active membership and one subscription outside the application. Sign in, refresh, and log out. A user whose roles are all inactive sees the approved membership message and gets no session.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 03 — Password reset and request guards

Objective: Forgot-password reset works for an existing account, and every later request rejects a revoked, expired, or ineligible session.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. AUTH-012 — The system rejects revoked, expired, or ineligible sessions (3 points, 6 hours)
2. SEC-001 — The system checks staff authorisation on every request (5 points, 10 hours)
3. AUTH-007 — A user requests a password-reset link (3 points, 6 hours)
4. AUTH-008 — A user resets a password with a single-use token (5 points, 10 hours)

Expected deliverable: Forgot-password reset works for an existing account, and every later request rejects a revoked, expired, or ineligible session.

Testing and acceptance: Unknown emails get the same reset response. A used, expired, or wrong-purpose token is rejected. Reset revokes existing sessions. An employee of an inactive subscription cannot open an operational route.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 04 — Password change and tenant context

Objective: An authenticated member can change a password, and business routes run inside the verified business context with an audit record.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. AUTH-009 — A user changes their password (3 points, 6 hours)
2. AUTH-010 — A user updates their personal profile (2 points, 4 hours)
3. SEC-002 — The system sets verified business context (3 points, 6 hours)
4. SEC-003 — The system prevents cross-tenant data access (3 points, 6 hours)
5. SEC-004 — The system keeps database role boundaries (2 points, 4 hours)
6. SEC-005 — The system records auditable business actions (3 points, 6 hours)

Expected deliverable: An authenticated member can change a password, and business routes run inside the verified business context with an audit record.

Testing and acceptance: Change password and confirm the old password fails. A request for another business returns no rows. app_public_report still cannot select staff tables. One business action writes one audit event in the same transaction.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 05 — Owner registration

Objective: A prospective owner registers and creates the business in one transaction, then verifies email.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. Case-insensitive email uniqueness and the subscription status check are already applied.

Ordered stories:

1. SUB-001 — A prospective customer views subscription plans (3 points, 6 hours)
2. AUTH-001 — A prospective owner registers an account (5 points, 10 hours)
3. BUS-001 — An owner opens a business (3 points, 6 hours)
4. AUTH-002 — A user verifies their email address (3 points, 6 hours)
5. AUTH-003 — A user requests a new email verification link (2 points, 4 hours)

Expected deliverable: A prospective owner registers and creates the business in one transaction, then verifies email.

Testing and acceptance: Submit the registration form. User, Business, owner role, owner profile, and an incomplete subscription commit together. A forced rollback leaves no User. The verification link works once. A second use fails.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 06 — Reliable background work

Objective: The worker can take one business job from the outbox and process it once.

Workload: 14 points, 28 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. SUB-002 — A business owner confirms a subscription plan (3 points, 6 hours)
2. SYS-001 — The system queues work in the outbox (5 points, 10 hours)
3. SYS-002 — A worker processes one business at a time (3 points, 6 hours)
4. SYS-004 — The system prevents duplicate job effects (3 points, 6 hours)

Expected deliverable: The worker can take one business job from the outbox and process it once.

Testing and acceptance: Two workers cannot complete the same new job. A job for business A cannot read business B. A repeated delivery does not apply the effect twice.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 07 — Checkout and activation

Objective: The owner can pay in Stripe test mode and the webhook is the only step that marks the subscription active.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. SUB-003 — A business owner completes Stripe Checkout (5 points, 10 hours)
2. SUB-004 — The system processes a Stripe subscription event (5 points, 10 hours)
3. SUB-016 — The system handles duplicate or out-of-order Stripe webhooks (3 points, 6 hours)
4. SUB-005 — The system activates the subscription (3 points, 6 hours)

Expected deliverable: The owner can pay in Stripe test mode and the webhook is the only step that marks the subscription active.

Testing and acceptance: Complete Checkout with the sandbox card. The success page leaves the subscription incomplete until the webhook. Replaying the event does not create a second subscription. An unknown Stripe status is stored as incomplete.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 08 — Billing changes

Objective: The owner can open the billing portal, see the subscription, and cancel the business without treating the browser redirect as payment.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. SUB-009 — A business owner updates billing in the Stripe Customer Portal (3 points, 6 hours)
2. SUB-006 — A business owner views subscription details (2 points, 4 hours)
3. SUB-010 — The system processes a successful recurring payment (2 points, 4 hours)
4. SUB-011 — The system handles a failed payment (3 points, 6 hours)
5. SUB-012 — A business owner cancels their subscription (3 points, 6 hours)
6. BUS-007 — A business owner deactivates the business (3 points, 6 hours)

Expected deliverable: The owner can open the billing portal, see the subscription, and cancel the business without treating the browser redirect as payment.

Testing and acceptance: Portal opens the sandbox configuration. A failed payment becomes past_due and blocks employees. Cancel closes the business and asks Stripe to cancel. The success URL alone does not activate or cancel.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 09 — Plan changes and job recovery

Objective: The owner can upgrade, downgrade, and reactivate, and a failed job retries until it is exhausted.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. SUB-007 — A business owner upgrades their subscription (2 points, 4 hours)
2. SUB-008 — A business owner downgrades their subscription (3 points, 6 hours)
3. SUB-013 — A business owner reactivates their subscription (3 points, 6 hours)
4. SUB-015 — A business owner views invoices in the Stripe Customer Portal (2 points, 4 hours)
5. SYS-003 — The system retries a recoverable job (3 points, 6 hours)
6. SYS-005 — The system records exhausted jobs (3 points, 6 hours)

Expected deliverable: The owner can upgrade, downgrade, and reactivate, and a failed job retries until it is exhausted.

Testing and acceptance: Upgrade and downgrade keep one subscription. Reactivation uses the same business. A failing job retries, then lands in the exhausted state and does not run forever.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 10 — Cleaner invitation

Objective: The owner invites a cleaner, the cleaner accepts, and the owner can deactivate that role.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. UserRole.deactivatedAt is already applied.

Ordered stories:

1. EMP-003 — An authorised user invites a cleaner (3 points, 6 hours)
2. EMP-004 — An invited person accepts an invitation (5 points, 10 hours)
3. EMP-005 — An authorised user resends or revokes an invitation (3 points, 6 hours)
4. EMP-006 — An authorised user views employees (2 points, 4 hours)
5. EMP-009 — A business owner deactivates one role in the business (3 points, 6 hours)

Expected deliverable: The owner invites a cleaner, the cleaner accepts, and the owner can deactivate that role.

Testing and acceptance: A new person gets a User and the cleaner role in one transaction. An existing user reuses the User. Deactivation keeps the row. The next request with the old access token fails for that role.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 11 — Roles and restoration

Objective: The owner can invite a supervisor or receptionist, change a role by invitation, and restore a deactivated role only by a new invitation.

Workload: 15 points, 30 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. EMP-010 — A business owner reactivates an existing role (3 points, 6 hours)
2. EMP-001 — An authorised user invites a supervisor (2 points, 4 hours)
3. EMP-002 — A business owner invites a receptionist (2 points, 4 hours)
4. EMP-007 — An authorised user updates an employee profile (3 points, 6 hours)
5. EMP-008 — A business owner changes employee roles by invitation (5 points, 10 hours)

Expected deliverable: The owner can invite a supervisor or receptionist, change a role by invitation, and restore a deactivated role only by a new invitation.

Testing and acceptance: Acceptance of a restoration invitation clears deactivatedAt on the same row and does not insert a second role. A direct clear without an invitation is not available.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 12 — Sites

Objective: The owner creates and maintains a site, assigns a supervisor, and can switch the active business.

Workload: 15 points, 30 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. BUS-005 — A user switches active business and role (3 points, 6 hours)
2. SITE-001 — An authorised user creates a site (3 points, 6 hours)
3. SITE-002 — An authorised user views sites (2 points, 4 hours)
4. SITE-003 — An authorised user updates a site (2 points, 4 hours)
5. SITE-004 — An authorised user deactivates a site (2 points, 4 hours)
6. SITE-005 — An authorised user sets the site supervisor (3 points, 6 hours)

Expected deliverable: The owner creates and maintains a site, assigns a supervisor, and can switch the active business.

Testing and acceptance: Create, view, update, and deactivate a site. A user with two businesses sees only the selected business. A cleaner cannot create a site.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 13 — Shift schedules

Objective: A supervisor creates, changes, and cancels a recurring shift.

Workload: 13 points, 26 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. SCH-001 — A supervisor creates a shift schedule (3 points, 6 hours)
2. SCH-002 — A shift schedule defines its recurrence (5 points, 10 hours)
3. SCH-010 — A supervisor changes a future shift schedule (3 points, 6 hours)
4. SCH-012 — A supervisor cancels a shift schedule (2 points, 4 hours)

Expected deliverable: A supervisor creates, changes, and cancels a recurring shift.

Testing and acceptance: Create a weekly shift, change a future occurrence, and cancel it. Past occurrences stay unchanged.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 14 — Assignments and active QR

Objective: A cleaner is assigned to a shift, can see that shift, and the site has one active QR identity.

Workload: 12 points, 24 hours. Reserve remains 8 hours.

Required database migrations: None. The unique token and one ACTIVE label are already applied.

Ordered stories:

1. SITE-006 — An authorised user assigns a cleaner to a shift (3 points, 6 hours)
2. SCH-006 — A cleaner views assigned shifts (2 points, 4 hours)
3. SITE-007 — An authorised user ends a shift assignment (2 points, 4 hours)
4. SITE-010 — An authorised user registers a site QR label (5 points, 10 hours)

Expected deliverable: A cleaner is assigned to a shift, can see that shift, and the site has one active QR identity.

Testing and acceptance: Assign and end an assignment. The cleaner sees only that assignment. A second active label fails.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 15 — QR replacement and public resolution

Objective: A supervisor replaces a site QR identity, a public token resolves one site, and maintenance jobs can run.

Workload: 13 points, 26 hours. Reserve remains 8 hours.

Required database migrations: None. The one PENDING replacement index is already applied. No archive table is added.

Ordered stories:

1. SITE-011 — A supervisor replaces a site QR identity (5 points, 10 hours)
2. PUB-004 — The system resolves one site from a shared QR token (3 points, 6 hours)
3. SYS-006 — The system runs approved maintenance jobs (5 points, 10 hours)

Expected deliverable: A supervisor replaces a site QR identity, a public token resolves one site, and maintenance jobs can run.

Testing and acceptance: A second pending replacement fails. Cancelling it allows another. The public token resolves one site and ignores a caller-supplied business id. The pending-upload job skips AVAILABLE rows.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 16 — Attendance check-in

Objective: A cleaner scans the site QR and checks in only when the assignment and label are valid.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: TEC-001 adds the remaining Version 10 constraints: one open attendance, attendance immutability, one active inspection template, and one conversation initiator. Stop if existing rows conflict. Do not drop QR columns.

Ordered stories:

1. TEC-001 — Enforce the Version 10 constraints the migration does not yet have (8 points, 16 hours)
2. ATT-001 — A cleaner scans a site QR code to check in (3 points, 6 hours)
3. ATT-005 — The system validates attendance eligibility (5 points, 10 hours)

Expected deliverable: A cleaner scans the site QR and checks in only when the assignment and label are valid.

Testing and acceptance: Check in from the active label. A retired label and a cleaner without the assignment are rejected. The new constraints reject a second open attendance.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 17 — Attendance history

Objective: The cleaner can check out and review history, and a manager can review the site.

Workload: 12 points, 24 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. ATT-002 — A cleaner checks out (3 points, 6 hours)
2. ATT-007 — A cleaner views their attendance history (3 points, 6 hours)
3. ATT-010 — A manager reviews attendance (3 points, 6 hours)
4. ATT-006 — The system reminds a cleaner to check out (3 points, 6 hours)

Expected deliverable: The cleaner can check out and review history, and a manager can review the site.

Testing and acceptance: Check out the open attendance. A manager sees the site history and a cleaner sees only their own. The reminder condition is recorded for later delivery.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 18 — Text public reports

Objective: A visitor scans the site code and submits a text report that the supervisor can see.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. PUB-001 — A member of the public scans a site QR code (3 points, 6 hours)
2. PUB-002 — A member of the public submits a cleaning report (5 points, 10 hours)
3. PUB-005 — The system rate-limits public submissions (3 points, 6 hours)
4. PUB-006 — Authorised staff view incoming reports (3 points, 6 hours)
5. PUB-007 — The system routes a report to the site supervisor (2 points, 4 hours)

Expected deliverable: A visitor scans the site code and submits a text report that the supervisor can see.

Testing and acceptance: Submit a report with no photograph. The fifth submission inside the rate limit is rejected. Staff in another business cannot see it. The site supervisor receives it.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 19 — Report decisions and photograph preparation

Objective: The supervisor assigns and closes text corrective work, and the PWA can prepare a photograph without uploading it.

Workload: 11 points, 22 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. PUB-008 — A supervisor assigns corrective work to a cleaner (3 points, 6 hours)
2. PUB-010 — A supervisor resolves or dismisses a report (3 points, 6 hours)
3. SEC-011 — The PWA prepares a photograph before upload (5 points, 10 hours)

Expected deliverable: The supervisor assigns and closes text corrective work, and the PWA can prepare a photograph without uploading it.

Testing and acceptance: Assign a cleaner and resolve the report. Prepare a valid image and reject an oversized decoded image.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 20 — Private photographs

Objective: A visitor can attach one, two, or three photographs to a saved report, and the files stay private.

Workload: 13 points, 26 hours. Reserve remains 8 hours.

Required database migrations: No new table. PUB-003 adds authorise_public_report_upload. The three-photograph trigger is already applied.

Ordered stories:

1. SEC-006 — The system stores files privately (8 points, 16 hours)
2. PUB-003 — A reporter attaches a photograph to a new report (5 points, 10 hours)

Expected deliverable: A visitor can attach one, two, or three photographs to a saved report, and the files stay private.

Testing and acceptance: Save the report first. Each photograph uses its own signed token. The fourth is rejected. A cleaner completion photograph does not consume the anonymous count. An expired or altered token never uploads.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 21 — Completion photographs and equipment

Objective: The assigned cleaner finishes the report with photographs, and the business can register equipment.

Workload: 14 points, 28 hours. Reserve remains 8 hours.

Required database migrations: None. The photograph trigger already covers completion photographs.

Ordered stories:

1. PUB-009 — A cleaner updates work on an assigned report (5 points, 10 hours)
2. EQP-001 — An authorised user registers equipment (3 points, 6 hours)
3. EQP-002 — An authorised user views equipment (2 points, 4 hours)
4. EQP-003 — An authorised user updates equipment details (2 points, 4 hours)
5. EQP-012 — An authorised user reprints an equipment QR label (2 points, 4 hours)

Expected deliverable: The assigned cleaner finishes the report with photographs, and the business can register equipment.

Testing and acceptance: Update the assigned report with up to three photographs. Register, view, update, and reprint an equipment label. Another business cannot read the equipment.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 22 — Equipment faults

Objective: A cleaner reports a fault with photographs and a supervisor can finish, retire, or transfer the equipment.

Workload: 13 points, 26 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. EQP-006 — A cleaner reports damaged equipment (5 points, 10 hours)
2. EQP-009 — A supervisor marks a fault done (3 points, 6 hours)
3. EQP-011 — An authorised user retires equipment (2 points, 4 hours)
4. EQP-010 — An authorised user transfers equipment between sites (3 points, 6 hours)

Expected deliverable: A cleaner reports a fault with photographs and a supervisor can finish, retire, or transfer the equipment.

Testing and acceptance: Report a fault with one to three photographs. The fourth fails. Mark it done, retire the item, and transfer it to another site in the same business.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 23 — Supplies

Objective: A cleaner requests a catalogue item, a supervisor decides it, and a receptionist sees only the approved request.

Workload: 15 points, 30 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. SUP-001 — An authorised user registers a catalogue item (3 points, 6 hours)
2. SUP-002 — An authorised user views the supply catalogue (2 points, 4 hours)
3. SUP-003 — An authorised user updates a catalogue item (2 points, 4 hours)
4. SUP-005 — A cleaner requests supplies without a QR scan (3 points, 6 hours)
5. SUP-006 — A supervisor reviews a supply request (3 points, 6 hours)
6. SUP-012 — A receptionist views approved supply requests (2 points, 4 hours)

Expected deliverable: A cleaner requests a catalogue item, a supervisor decides it, and a receptionist sees only the approved request.

Testing and acceptance: Create the catalogue item and request it without a QR scan. A receptionist cannot see a pending request. A cleaner cannot approve it.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 24 — Inspection templates

Objective: A supervisor starts an inspection from the site QR and records the result.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. The one-active-template constraint is included in TEC-001.

Ordered stories:

1. QLT-001 — A supervisor creates an inspection template (5 points, 10 hours)
2. QLT-002 — A supervisor issues a new template version (3 points, 6 hours)
3. QLT-003 — A supervisor starts an inspection from the site QR (3 points, 6 hours)
4. QLT-004 — A supervisor records inspection results (5 points, 10 hours)

Expected deliverable: A supervisor starts an inspection from the site QR and records the result.

Testing and acceptance: Issue a template version, start it from the active site token, and save the result. A second active template for the same purpose fails.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 25 — Inspection responses

Objective: The supervisor assigns a cleaner, the cleaner responds with photographs, and the history remains visible.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. Before and after photographs share the inspection maximum of three.

Ordered stories:

1. QLT-006 — A supervisor uploads inspection photographs (3 points, 6 hours)
2. QLT-007 — A supervisor assigns a corrective cleaner (3 points, 6 hours)
3. QLT-008 — A cleaner submits an inspection response (5 points, 10 hours)
4. QLT-009 — A supervisor reviews an inspection response (3 points, 6 hours)
5. QLT-010 — An authorised user reviews inspection history (2 points, 4 hours)

Expected deliverable: The supervisor assigns a cleaner, the cleaner responds with photographs, and the history remains visible.

Testing and acceptance: Assign the cleaner. Submit a response with up to three photographs in total for that inspection. Review it and open the history.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 26 — Direct messages

Objective: Two members of the same business can exchange a text message after the conversation is saved.

Workload: 15 points, 30 hours. Reserve remains 8 hours.

Required database migrations: None. Message attachments stay deferred. The one-initiator constraint is included in TEC-001.

Ordered stories:

1. MSG-001 — A user starts or reuses a direct conversation (5 points, 10 hours)
2. MSG-004 — A participant sends a message (3 points, 6 hours)
3. MSG-006 — A user views conversations and history (2 points, 4 hours)
4. MSG-007 — A user reads messages by opening a conversation (2 points, 4 hours)
5. MSG-012 — The system delivers message events after commit (3 points, 6 hours)

Expected deliverable: Two members of the same business can exchange a text message after the conversation is saved.

Testing and acceptance: Start a direct conversation, send text, reopen the history, and mark it read. A message is not delivered before its transaction commits.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 27 — Group messages and history

Objective: A member can use a group conversation, edit or delete an unseen message, hide a conversation, and search visible text.

Workload: 15 points, 30 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. MSG-002 — A user starts a group conversation (3 points, 6 hours)
2. MSG-008 — The system maintains the conversation unseen indicator (3 points, 6 hours)
3. MSG-009 — The sender edits a message before anyone sees it (2 points, 4 hours)
4. MSG-010 — The sender deletes a message before anyone sees it (2 points, 4 hours)
5. MSG-013 — A participant hides a conversation for themselves (2 points, 4 hours)
6. MSG-014 — A participant searches visible message text (3 points, 6 hours)

Expected deliverable: A member can use a group conversation, edit or delete an unseen message, hide a conversation, and search visible text.

Testing and acceptance: Add a group. The unseen indicator clears on open. An edit after someone has seen the message fails. Search does not return hidden conversations or another business.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 28 — Notification centre

Objective: Business and Professional users receive an in-app notification, including the attendance checkout reminder.

Workload: 15 points, 30 hours. Reserve remains 8 hours.

Required database migrations: None. The eight notification types are seeded by this sprint. No operational email is added.

Ordered stories:

1. NTF-009 — The system creates default notification preferences (3 points, 6 hours)
2. NTF-001 — The system creates a notification for a business event (5 points, 10 hours)
3. NTF-002 — A user views notifications or contextual alerts (2 points, 4 hours)
4. NTF-006 — The system sends the attendance checkout reminder (3 points, 6 hours)
5. NTF-003 — A user marks a notification as read (2 points, 4 hours)

Expected deliverable: Business and Professional users receive an in-app notification, including the attendance checkout reminder.

Testing and acceptance: Create a notification after a committed event. Open the centre on an entitled plan. A Basic plan still gets the required alert. The checkout reminder is delivered for the open attendance.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 29 — Push and preferences

Objective: A user can manage notification preferences, and Professional push is delivered and retried.

Workload: 13 points, 26 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. NTF-004 — A user marks visible notifications as read (2 points, 4 hours)
2. NTF-005 — A user updates notification preferences (3 points, 6 hours)
3. NTF-007 — The system delivers Professional push notifications (5 points, 10 hours)
4. NTF-008 — The system retries a failed notification delivery (3 points, 6 hours)

Expected deliverable: A user can manage notification preferences, and Professional push is delivered and retried.

Testing and acceptance: Mark the visible notifications read. Disable an optional type and confirm it stops. Push is not sent on Basic. A failed delivery retries.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 30 — Business profile and dashboards

Objective: The owner completes and updates the business profile, and the owner and supervisor dashboards show only their own business.

Workload: 16 points, 32 hours. Reserve remains 8 hours.

Required database migrations: None. The business logo remains one optional image and is outside the three-photograph cap.

Ordered stories:

1. BUS-003 — A business owner completes the business profile (5 points, 10 hours)
2. BUS-004 — A business owner updates business information (3 points, 6 hours)
3. RPT-001 — A business owner views the business dashboard (5 points, 10 hours)
4. RPT-002 — A supervisor views assigned sites (3 points, 6 hours)

Expected deliverable: The owner completes and updates the business profile, and the owner and supervisor dashboards show only their own business.

Testing and acceptance: Save the profile and an optional logo, then update the business details. The supervisor dashboard shows assigned sites. The owner dashboard reads the operational records.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 31 — Operations and backups

Objective: A cleaner sees only their own work, the owner can review the business audit, and an operator has a backup and a rehearsed restore.

Workload: 14 points, 28 hours. Reserve remains 8 hours.

Required database migrations: None. No archive database is added.

Ordered stories:

1. RPT-003 — A cleaner views their own work (3 points, 6 hours)
2. ADM-009 — A business owner reviews their audit history (3 points, 6 hours)
3. SYS-007 — The platform uses managed database backups (3 points, 6 hours)
4. SYS-008 — An operator rehearses restore (5 points, 10 hours)

Expected deliverable: A cleaner sees only their own work, the owner can review the business audit, and an operator has a backup and a rehearsed restore.

Testing and acceptance: The cleaner dashboard excludes another cleaner's work. The owner sees only this business's audit. A documented backup exists. A restore rehearsal is recorded against a non-production copy.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 32 — Privacy assessment and retention

Objective: The launch privacy assessment and the internal retention policy are written before any public launch.

Workload: 10 points, 20 hours. Reserve remains 8 hours.

Required database migrations: None. PRV-003 does not add deletion automation.

Ordered stories:

1. PRV-001 — Assess Australian privacy obligations before launch (5 points, 10 hours)
2. PRV-003 — Approve an internal data retention policy (5 points, 10 hours)

Expected deliverable: The launch privacy assessment and the internal retention policy are written before any public launch.

Testing and acceptance: The assessment covers the Australian Privacy Principles that the launch uses, including APP 11. The retention policy states periods for the data the product stores. Version 10 archive ages are not copied in as those periods.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.

## Sprint 33 — Privacy notices and operator procedure

Objective: The public notices and the operator procedure for a privacy request are ready for launch.

Workload: 10 points, 20 hours. Reserve remains 8 hours.

Required database migrations: None.

Ordered stories:

1. PRV-002 — Publish the privacy policy and collection notices (5 points, 10 hours)
2. PRV-004 — Handle a privacy request through an authorised operator (5 points, 10 hours)

Expected deliverable: The public notices and the operator procedure for a privacy request are ready for launch.

Testing and acceptance: Registration and the public report form show the collection notice. A privacy request can be handled by an authorised operator without a cross-tenant application login.

Definition of Done: the shared definition above, plus the testing steps for this sprint pass on the local stack.
