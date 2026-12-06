# Development sequence

Release 1 implementation order for one developer. Deferred stories are listed after the sequence and have no sprint.

The order follows the approved increments: shells, sign-in for an existing membership, owner registration, invitations, sites and shifts, attendance and a text public report, then photographs, equipment, supplies, inspections, messages, notifications, dashboards, operations, and the launch privacy documents.

Each story is one vertical slice of the behaviour named in `REFINED_USER_STORIES.md`. A story is not finished when its table already exists.

## Resolved planning dependencies

These story texts refer to each other in both directions or in an order the approved increments do not use. The business rule is unchanged.

- AUTH-001 and BUS-001 are one registration transaction. They are sequenced in the same sprint. The import uses Relates, not a pair of Blocks links.
- SUB-014 is a reader of `Subscription.status`. Sign-in is developed before Checkout, as Increment 0 requires, and is tested with a seeded active membership. SUB-005 remains the only webhook path that sets `active`.
- AUTH-012 checks `UserRole.deactivatedAt` before EMP-009 builds the owner screen. The column is already applied.
- ATT-006 records that a checkout reminder is due. NTF-006 delivers it after the notification centre exists.
- BUS-007 and SUB-012 close a business together: deactivate the business and cancel the Stripe subscription. They share a sprint and use Relates.
- EMP-004 accepts whichever invitation exists. The first acceptance is sequenced after EMP-003. Supervisor and receptionist invitations reuse that acceptance.
- EMP-005 resend and revoke is built with the cleaner invitation. EMP-001 reuses it when the supervisor invitation is added.
- PRV-002 waits for PRV-001 and PRV-003. PRV-003 stays out of the early sprints and is sequenced in the pre-launch privacy sprint, which matches the decision to postpone it without dropping it from Release 1.

## Documentation that is behind the applied database

`DEVELOPMENT_ROADMAP.md` still says the photograph work is not migrated and that DB-01 is the next migration. `REQUIREMENTS_REVIEW.md` still says AccountToken is absent and that a public photograph needs a one-row unique index. Those sentences are older than the applied migrations and Q-029. The sequence uses the applied database: AccountToken, email uniqueness, the subscription status check, `deactivatedAt`, the QR indexes, one pending replacement, and the three-photograph trigger. The one-row anonymous index is not part of this plan.

## Repository already present

PostgreSQL, the six roles, row security, the business schema, and the billing package for the sandbox prices are present. There is no API, worker, or PWA application yet. No story is marked Done.

## Release 1 order

| Sequence | Story | Sprint | Points | Hours |
| --- | --- | --- | --- | --- |
| 1 | TEC-003 — Add the API, worker, and PWA shells | Sprint 01 — Foundations | 8 | 16 |
| 2 | TEC-002 — Give each runtime process its own database login | Sprint 01 — Foundations | 3 | 6 |
| 3 | TEC-004 — Validate server configuration at startup | Sprint 01 — Foundations | 3 | 6 |
| 4 | SYS-009 — The system exposes health checks | Sprint 01 — Foundations | 2 | 4 |
| 5 | AUTH-013 — The system invalidates used or expired account tokens | Sprint 02 — Sign in | 2 | 4 |
| 6 | SUB-014 — The system evaluates subscription entitlements | Sprint 02 — Sign in | 5 | 10 |
| 7 | AUTH-004 — A user logs in and selects an eligible business role | Sprint 02 — Sign in | 5 | 10 |
| 8 | AUTH-005 — A user logs out | Sprint 02 — Sign in | 2 | 4 |
| 9 | AUTH-006 — The system refreshes an authenticated session | Sprint 02 — Sign in | 2 | 4 |
| 10 | AUTH-012 — The system rejects revoked, expired, or ineligible sessions | Sprint 03 — Password reset and request guards | 3 | 6 |
| 11 | SEC-001 — The system checks staff authorisation on every request | Sprint 03 — Password reset and request guards | 5 | 10 |
| 12 | AUTH-007 — A user requests a password-reset link | Sprint 03 — Password reset and request guards | 3 | 6 |
| 13 | AUTH-008 — A user resets a password with a single-use token | Sprint 03 — Password reset and request guards | 5 | 10 |
| 14 | AUTH-009 — A user changes their password | Sprint 04 — Password change and tenant context | 3 | 6 |
| 15 | AUTH-010 — A user updates their personal profile | Sprint 04 — Password change and tenant context | 2 | 4 |
| 16 | SEC-002 — The system sets verified business context | Sprint 04 — Password change and tenant context | 3 | 6 |
| 17 | SEC-003 — The system prevents cross-tenant data access | Sprint 04 — Password change and tenant context | 3 | 6 |
| 18 | SEC-004 — The system keeps database role boundaries | Sprint 04 — Password change and tenant context | 2 | 4 |
| 19 | SEC-005 — The system records auditable business actions | Sprint 04 — Password change and tenant context | 3 | 6 |
| 20 | SUB-001 — A prospective customer views subscription plans | Sprint 05 — Owner registration | 3 | 6 |
| 21 | AUTH-001 — A prospective owner registers an account | Sprint 05 — Owner registration | 5 | 10 |
| 22 | BUS-001 — An owner opens a business | Sprint 05 — Owner registration | 3 | 6 |
| 23 | AUTH-002 — A user verifies their email address | Sprint 05 — Owner registration | 3 | 6 |
| 24 | AUTH-003 — A user requests a new email verification link | Sprint 05 — Owner registration | 2 | 4 |
| 25 | SUB-002 — A business owner confirms a subscription plan | Sprint 06 — Reliable background work | 3 | 6 |
| 26 | SYS-001 — The system queues work in the outbox | Sprint 06 — Reliable background work | 5 | 10 |
| 27 | SYS-002 — A worker processes one business at a time | Sprint 06 — Reliable background work | 3 | 6 |
| 28 | SYS-004 — The system prevents duplicate job effects | Sprint 06 — Reliable background work | 3 | 6 |
| 29 | SUB-003 — A business owner completes Stripe Checkout | Sprint 07 — Checkout and activation | 5 | 10 |
| 30 | SUB-004 — The system processes a Stripe subscription event | Sprint 07 — Checkout and activation | 5 | 10 |
| 31 | SUB-016 — The system handles duplicate or out-of-order Stripe webhooks | Sprint 07 — Checkout and activation | 3 | 6 |
| 32 | SUB-005 — The system activates the subscription | Sprint 07 — Checkout and activation | 3 | 6 |
| 33 | SUB-009 — A business owner updates billing in the Stripe Customer Portal | Sprint 08 — Billing changes | 3 | 6 |
| 34 | SUB-006 — A business owner views subscription details | Sprint 08 — Billing changes | 2 | 4 |
| 35 | SUB-010 — The system processes a successful recurring payment | Sprint 08 — Billing changes | 2 | 4 |
| 36 | SUB-011 — The system handles a failed payment | Sprint 08 — Billing changes | 3 | 6 |
| 37 | SUB-012 — A business owner cancels their subscription | Sprint 08 — Billing changes | 3 | 6 |
| 38 | BUS-007 — A business owner deactivates the business | Sprint 08 — Billing changes | 3 | 6 |
| 39 | SUB-007 — A business owner upgrades their subscription | Sprint 09 — Plan changes and job recovery | 2 | 4 |
| 40 | SUB-008 — A business owner downgrades their subscription | Sprint 09 — Plan changes and job recovery | 3 | 6 |
| 41 | SUB-013 — A business owner reactivates their subscription | Sprint 09 — Plan changes and job recovery | 3 | 6 |
| 42 | SUB-015 — A business owner views invoices in the Stripe Customer Portal | Sprint 09 — Plan changes and job recovery | 2 | 4 |
| 43 | SYS-003 — The system retries a recoverable job | Sprint 09 — Plan changes and job recovery | 3 | 6 |
| 44 | SYS-005 — The system records exhausted jobs | Sprint 09 — Plan changes and job recovery | 3 | 6 |
| 45 | EMP-003 — An authorised user invites a cleaner | Sprint 10 — Cleaner invitation | 3 | 6 |
| 46 | EMP-004 — An invited person accepts an invitation | Sprint 10 — Cleaner invitation | 5 | 10 |
| 47 | EMP-005 — An authorised user resends or revokes an invitation | Sprint 10 — Cleaner invitation | 3 | 6 |
| 48 | EMP-006 — An authorised user views employees | Sprint 10 — Cleaner invitation | 2 | 4 |
| 49 | EMP-009 — A business owner deactivates one role in the business | Sprint 10 — Cleaner invitation | 3 | 6 |
| 50 | EMP-010 — A business owner reactivates an existing role | Sprint 11 — Roles and restoration | 3 | 6 |
| 51 | EMP-001 — An authorised user invites a supervisor | Sprint 11 — Roles and restoration | 2 | 4 |
| 52 | EMP-002 — A business owner invites a receptionist | Sprint 11 — Roles and restoration | 2 | 4 |
| 53 | EMP-007 — An authorised user updates an employee profile | Sprint 11 — Roles and restoration | 3 | 6 |
| 54 | EMP-008 — A business owner changes employee roles by invitation | Sprint 11 — Roles and restoration | 5 | 10 |
| 55 | BUS-005 — A user switches active business and role | Sprint 12 — Sites | 3 | 6 |
| 56 | SITE-001 — An authorised user creates a site | Sprint 12 — Sites | 3 | 6 |
| 57 | SITE-002 — An authorised user views sites | Sprint 12 — Sites | 2 | 4 |
| 58 | SITE-003 — An authorised user updates a site | Sprint 12 — Sites | 2 | 4 |
| 59 | SITE-004 — An authorised user deactivates a site | Sprint 12 — Sites | 2 | 4 |
| 60 | SITE-005 — An authorised user sets the site supervisor | Sprint 12 — Sites | 3 | 6 |
| 61 | SCH-001 — A supervisor creates a shift schedule | Sprint 13 — Shift schedules | 3 | 6 |
| 62 | SCH-002 — A shift schedule defines its recurrence | Sprint 13 — Shift schedules | 5 | 10 |
| 63 | SCH-010 — A supervisor changes a future shift schedule | Sprint 13 — Shift schedules | 3 | 6 |
| 64 | SCH-012 — A supervisor cancels a shift schedule | Sprint 13 — Shift schedules | 2 | 4 |
| 65 | SITE-006 — An authorised user assigns a cleaner to a shift | Sprint 14 — Assignments and active QR | 3 | 6 |
| 66 | SCH-006 — A cleaner views assigned shifts | Sprint 14 — Assignments and active QR | 2 | 4 |
| 67 | SITE-007 — An authorised user ends a shift assignment | Sprint 14 — Assignments and active QR | 2 | 4 |
| 68 | SITE-010 — An authorised user registers a site QR label | Sprint 14 — Assignments and active QR | 5 | 10 |
| 69 | SITE-011 — A supervisor replaces a site QR identity | Sprint 15 — QR replacement and public resolution | 5 | 10 |
| 70 | PUB-004 — The system resolves one site from a shared QR token | Sprint 15 — QR replacement and public resolution | 3 | 6 |
| 71 | SYS-006 — The system runs approved maintenance jobs | Sprint 15 — QR replacement and public resolution | 5 | 10 |
| 72 | TEC-001 — Enforce the Version 10 constraints the migration does not yet have | Sprint 16 — Attendance check-in | 8 | 16 |
| 73 | ATT-001 — A cleaner scans a site QR code to check in | Sprint 16 — Attendance check-in | 3 | 6 |
| 74 | ATT-005 — The system validates attendance eligibility | Sprint 16 — Attendance check-in | 5 | 10 |
| 75 | ATT-002 — A cleaner checks out | Sprint 17 — Attendance history | 3 | 6 |
| 76 | ATT-007 — A cleaner views their attendance history | Sprint 17 — Attendance history | 3 | 6 |
| 77 | ATT-010 — A manager reviews attendance | Sprint 17 — Attendance history | 3 | 6 |
| 78 | ATT-006 — The system reminds a cleaner to check out | Sprint 17 — Attendance history | 3 | 6 |
| 79 | PUB-001 — A member of the public scans a site QR code | Sprint 18 — Text public reports | 3 | 6 |
| 80 | PUB-002 — A member of the public submits a cleaning report | Sprint 18 — Text public reports | 5 | 10 |
| 81 | PUB-005 — The system rate-limits public submissions | Sprint 18 — Text public reports | 3 | 6 |
| 82 | PUB-006 — Authorised staff view incoming reports | Sprint 18 — Text public reports | 3 | 6 |
| 83 | PUB-007 — The system routes a report to the site supervisor | Sprint 18 — Text public reports | 2 | 4 |
| 84 | PUB-008 — A supervisor assigns corrective work to a cleaner | Sprint 19 — Report decisions and photograph preparation | 3 | 6 |
| 85 | PUB-010 — A supervisor resolves or dismisses a report | Sprint 19 — Report decisions and photograph preparation | 3 | 6 |
| 86 | SEC-011 — The PWA prepares a photograph before upload | Sprint 19 — Report decisions and photograph preparation | 5 | 10 |
| 87 | SEC-006 — The system stores files privately | Sprint 20 — Private photographs | 8 | 16 |
| 88 | PUB-003 — A reporter attaches a photograph to a new report | Sprint 20 — Private photographs | 5 | 10 |
| 89 | PUB-009 — A cleaner updates work on an assigned report | Sprint 21 — Completion photographs and equipment | 5 | 10 |
| 90 | EQP-001 — An authorised user registers equipment | Sprint 21 — Completion photographs and equipment | 3 | 6 |
| 91 | EQP-002 — An authorised user views equipment | Sprint 21 — Completion photographs and equipment | 2 | 4 |
| 92 | EQP-003 — An authorised user updates equipment details | Sprint 21 — Completion photographs and equipment | 2 | 4 |
| 93 | EQP-012 — An authorised user reprints an equipment QR label | Sprint 21 — Completion photographs and equipment | 2 | 4 |
| 94 | EQP-006 — A cleaner reports damaged equipment | Sprint 22 — Equipment faults | 5 | 10 |
| 95 | EQP-009 — A supervisor marks a fault done | Sprint 22 — Equipment faults | 3 | 6 |
| 96 | EQP-011 — An authorised user retires equipment | Sprint 22 — Equipment faults | 2 | 4 |
| 97 | EQP-010 — An authorised user transfers equipment between sites | Sprint 22 — Equipment faults | 3 | 6 |
| 98 | SUP-001 — An authorised user registers a catalogue item | Sprint 23 — Supplies | 3 | 6 |
| 99 | SUP-002 — An authorised user views the supply catalogue | Sprint 23 — Supplies | 2 | 4 |
| 100 | SUP-003 — An authorised user updates a catalogue item | Sprint 23 — Supplies | 2 | 4 |
| 101 | SUP-005 — A cleaner requests supplies without a QR scan | Sprint 23 — Supplies | 3 | 6 |
| 102 | SUP-006 — A supervisor reviews a supply request | Sprint 23 — Supplies | 3 | 6 |
| 103 | SUP-012 — A receptionist views approved supply requests | Sprint 23 — Supplies | 2 | 4 |
| 104 | QLT-001 — A supervisor creates an inspection template | Sprint 24 — Inspection templates | 5 | 10 |
| 105 | QLT-002 — A supervisor issues a new template version | Sprint 24 — Inspection templates | 3 | 6 |
| 106 | QLT-003 — A supervisor starts an inspection from the site QR | Sprint 24 — Inspection templates | 3 | 6 |
| 107 | QLT-004 — A supervisor records inspection results | Sprint 24 — Inspection templates | 5 | 10 |
| 108 | QLT-006 — A supervisor uploads inspection photographs | Sprint 25 — Inspection responses | 3 | 6 |
| 109 | QLT-007 — A supervisor assigns a corrective cleaner | Sprint 25 — Inspection responses | 3 | 6 |
| 110 | QLT-008 — A cleaner submits an inspection response | Sprint 25 — Inspection responses | 5 | 10 |
| 111 | QLT-009 — A supervisor reviews an inspection response | Sprint 25 — Inspection responses | 3 | 6 |
| 112 | QLT-010 — An authorised user reviews inspection history | Sprint 25 — Inspection responses | 2 | 4 |
| 113 | MSG-001 — A user starts or reuses a direct conversation | Sprint 26 — Direct messages | 5 | 10 |
| 114 | MSG-004 — A participant sends a message | Sprint 26 — Direct messages | 3 | 6 |
| 115 | MSG-006 — A user views conversations and history | Sprint 26 — Direct messages | 2 | 4 |
| 116 | MSG-007 — A user reads messages by opening a conversation | Sprint 26 — Direct messages | 2 | 4 |
| 117 | MSG-012 — The system delivers message events after commit | Sprint 26 — Direct messages | 3 | 6 |
| 118 | MSG-002 — A user starts a group conversation | Sprint 27 — Group messages and history | 3 | 6 |
| 119 | MSG-008 — The system maintains the conversation unseen indicator | Sprint 27 — Group messages and history | 3 | 6 |
| 120 | MSG-009 — The sender edits a message before anyone sees it | Sprint 27 — Group messages and history | 2 | 4 |
| 121 | MSG-010 — The sender deletes a message before anyone sees it | Sprint 27 — Group messages and history | 2 | 4 |
| 122 | MSG-013 — A participant hides a conversation for themselves | Sprint 27 — Group messages and history | 2 | 4 |
| 123 | MSG-014 — A participant searches visible message text | Sprint 27 — Group messages and history | 3 | 6 |
| 124 | NTF-009 — The system creates default notification preferences | Sprint 28 — Notification centre | 3 | 6 |
| 125 | NTF-001 — The system creates a notification for a business event | Sprint 28 — Notification centre | 5 | 10 |
| 126 | NTF-002 — A user views notifications or contextual alerts | Sprint 28 — Notification centre | 2 | 4 |
| 127 | NTF-006 — The system sends the attendance checkout reminder | Sprint 28 — Notification centre | 3 | 6 |
| 128 | NTF-003 — A user marks a notification as read | Sprint 28 — Notification centre | 2 | 4 |
| 129 | NTF-004 — A user marks visible notifications as read | Sprint 29 — Push and preferences | 2 | 4 |
| 130 | NTF-005 — A user updates notification preferences | Sprint 29 — Push and preferences | 3 | 6 |
| 131 | NTF-007 — The system delivers Professional push notifications | Sprint 29 — Push and preferences | 5 | 10 |
| 132 | NTF-008 — The system retries a failed notification delivery | Sprint 29 — Push and preferences | 3 | 6 |
| 133 | BUS-003 — A business owner completes the business profile | Sprint 30 — Business profile and dashboards | 5 | 10 |
| 134 | BUS-004 — A business owner updates business information | Sprint 30 — Business profile and dashboards | 3 | 6 |
| 135 | RPT-001 — A business owner views the business dashboard | Sprint 30 — Business profile and dashboards | 5 | 10 |
| 136 | RPT-002 — A supervisor views assigned sites | Sprint 30 — Business profile and dashboards | 3 | 6 |
| 137 | RPT-003 — A cleaner views their own work | Sprint 31 — Operations and backups | 3 | 6 |
| 138 | ADM-009 — A business owner reviews their audit history | Sprint 31 — Operations and backups | 3 | 6 |
| 139 | SYS-007 — The platform uses managed database backups | Sprint 31 — Operations and backups | 3 | 6 |
| 140 | SYS-008 — An operator rehearses restore | Sprint 31 — Operations and backups | 5 | 10 |
| 141 | PRV-001 — Assess Australian privacy obligations before launch | Sprint 32 — Privacy assessment and retention | 5 | 10 |
| 142 | PRV-003 — Approve an internal data retention policy | Sprint 32 — Privacy assessment and retention | 5 | 10 |
| 143 | PRV-002 — Publish the privacy policy and collection notices | Sprint 33 — Privacy notices and operator procedure | 5 | 10 |
| 144 | PRV-004 — Handle a privacy request through an authorised operator | Sprint 33 — Privacy notices and operator procedure | 5 | 10 |

## Deferred backlog

These 18 stories stay in the Jira backlog on Release 2. They have no sprint, no story points, and no original estimate.

- AUTH-011 — A business owner cannot suspend a global account
- BUS-006 — A business owner transfers ownership
- ATT-011 — An authorised user exports attendance
- PUB-012 — The system notifies the reporter of resolution
- MSG-005 — A participant sends a message attachment
- RPT-010 — An authorised user exports reports
- ADM-001 — A platform administrator views registered businesses
- ADM-002 — A platform administrator views subscription information
- ADM-003 — A platform administrator manages subscription plans
- ADM-004 — A platform administrator manages plan features
- ADM-005 — A platform administrator manages tenant feature overrides
- ADM-006 — A platform administrator suspends a business
- ADM-007 — A platform administrator reactivates a business
- ADM-010 — A platform operator reviews audit records across businesses
- SEC-007 — A user requests access to their personal information
- SEC-008 — A business owner requests a business data export
- SEC-009 — A user requests account deletion
- SEC-010 — The system enforces a retention and deletion policy
