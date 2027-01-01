# Story change log (proposed)

Status: proposed backlog updated with product-owner decisions Q-001 through Q-020. This is not an instruction to implement.

Retained stories are unchanged and are not listed here. 63 stories were retained. 122 original stories are recorded below. 9 stories were added.

Merged stories leave the backlog. Their surviving identifiers stay. Split counts ADM-009 once; ADM-010 is listed with the new stories.

## Changes to candidate stories

| Original ID | Original description | Proposed change | Reason | Replacement | Owner approval |
| --- | --- | --- | --- | --- | --- |
| AUTH-001 | A user registers an account. | Narrowed to owner onboarding or invitation activation. | Version 10 has no open registration form. Credentials are set at activation. | AUTH-001 | Yes |
| AUTH-002 | A user verifies their email address. | Kept, and tied to emailVerifiedAt plus the invitation email match. | Acceptance must compare the verified email with invitedEmail. | AUTH-002 | Yes |
| AUTH-003 | A user requests a new verification email. | Separated from staff-invitation resend. | EMP-005 already covers invitation tokens. | AUTH-003 | Yes |
| AUTH-007 | A user requests a password reset. | Kept, blocked on token storage. | There is no account-token table. | AUTH-007 | Yes — Q-013 |
| AUTH-008 | A user resets their password. | Reset also revokes the shared session. | Version 10 logout and reset must not leave the old session alive. | AUTH-008 | Yes — Q-013 |
| AUTH-010 | A user updates their personal profile. | Limited to User name and phone. | Role profiles are business data under EMP-007. | AUTH-010 | Yes |
| AUTH-011 | A user is suspended or deactivated. | Limited to a global account action, which is not assigned to an owner. | Global status would lock every tenant. Membership end is EMP-009. | AUTH-011 | Yes — Q-006 |
| BUS-001 | A business owner creates a business. | Includes owner role and owner profile in the same transaction. | Those writes fail closed unless they share the new business id. | BUS-001 | Yes — Q-001 |
| BUS-002 | The system assigns the initial business owner role. | Merged into BUS-001. | It is not a separate user action. | BUS-001 | Yes |
| BUS-003 | A business owner completes their business profile. | Clarified as Business fields plus optional logo, after the business exists. | The owner profile row is created in BUS-001. | BUS-003 | Yes |
| BUS-005 | A user switches between authorised businesses, if supported. | The condition is removed. Active role switches with the business. | Version 10 already supports multiple UserRole rows. | BUS-005 | Yes — Q-005 |
| BUS-006 | A business owner transfers business ownership, if supported. | Deferred. | Owners cannot invite owners, and no transfer rule exists. | BUS-006 | Yes — Q-008 |
| BUS-007 | A business owner requests business closure. | Changed to deactivation without delete. | Foreign keys are restrict, and history is retained. | BUS-007 | Yes — Q-009 |
| SUB-001 | A prospective customer views subscription plans. | Prices stay outside PostgreSQL until approved. | Version 10 does not store a price list. | SUB-001 | Yes — Q-002 |
| SUB-007 | A business owner upgrades their subscription. | Webhook applies the change. Priority moved to P2. | The state machine is not final, so this is not the first billing slice. | SUB-007 | Yes — Q-002 |
| SUB-008 | A business owner downgrades their subscription. | Same webhook rule as upgrade. | Channel entitlements must not change before Stripe confirms. | SUB-008 | Yes — Q-002 |
| SUB-009 | A business owner updates their payment method. | Sent to Stripe. No local card data. | Version 10 forbids storing card details. | SUB-009 | Yes |
| SUB-015 | A business owner views invoices and payment history. | Stripe-hosted history unless a local table is approved. | No invoice entity exists. | SUB-015 | Yes — Q-016 |
| EMP-001 | A business owner invites a supervisor. | Receptionist may also invite a supervisor. | Version 10 section 16 overrides the older section 13 wording. | EMP-001 | Yes |
| EMP-002 | A business owner invites a receptionist. | Owner only, stated explicitly. | A receptionist cannot invite a receptionist. | EMP-002 | Yes |
| EMP-003 | An authorised user invites a cleaner. | Actors named: owner, receptionist, supervisor. | The candidate left the actor unnamed. | EMP-003 | Yes |
| EMP-007 | An authorised user updates employee information. | Limited to role-profile fields. | Personal account fields are AUTH-010. | EMP-007 | Yes |
| EMP-008 | A business owner changes employee roles. | Deferred. | No in-place role-change rule is written. | EMP-008 | Yes — Q-007 |
| EMP-009 | An authorised user deactivates an employee. | Ends the business membership, not the global account. | User.accountStatus is global. | EMP-009 | Yes |
| EMP-010 | An authorised user reactivates an employee. | Deferred with role change. | Reactivation is not specified. | EMP-010 | Yes — Q-007 |
| EMP-011 | An employee submits their availability. | Removed. | No availability entity or proposal rule. | None | Yes — confirm removal |
| EMP-012 | An employee requests leave. | Removed. | Leave and payroll are outside the platform. | None | Yes — confirm removal |
| EMP-013 | A supervisor approves or rejects leave. | Removed with EMP-012. | No leave workflow exists. | None | Yes — confirm removal |
| SITE-004 | An authorised user deactivates or archives a site. | Deactivate only. | Release 1 has no archive. | SITE-004 | Yes |
| SITE-005 | An authorised user assigns a supervisor to a site. | One Site.supervisorId, not a supervisor list. | Version 10 stores the responsible supervisor on the site. | SITE-005 | Yes |
| SITE-005 | Only the owner can change a site supervisor. | Owner or receptionist can assign and replace the supervisor. Supervisors still cannot assign, replace, or invite another supervisor. A supervisor-created site is assigned to that supervisor. | Approved 1 January 2027. | SITE-005 | Yes |
| SITE-006 | An authorised user assigns a cleaner to a site. | Assignment is to a shift schedule. | SiteAssignment references ShiftSchedule. | SITE-006 | Yes |
| SITE-007 | An authorised user removes a site assignment. | End the assignment. Do not delete it. | History is retained. | SITE-007 | Yes |
| SITE-008 | An authorised user grants site access to a non-staff user. | Removed. | Public reporters have no account. | None | Yes — confirm removal |
| SITE-009 | An authorised user revokes non-staff site access. | Removed with SITE-008. | There is no non-staff membership. | None | Yes — confirm removal |
| SITE-011 | An authorised user replaces or revokes a site QR code. | Replaced by the PENDING, CONFIRMED, and CANCELLED flow. | Section 26 removed the extra replacement states. | SITE-011 | Yes — Q-004 |
| SITE-011 | Assigned supervisor or owner replaces a site QR identity. | Receptionists may view, download, and print an existing site QR code. They must not start, confirm, cancel, or otherwise perform a site QR replacement. Owner and assigned supervisor replacement stays unchanged. | Approved 1 January 2027. | SITE-011 | Yes |
| SCH-001 | A supervisor creates a cleaning schedule. | Creates a ShiftSchedule, not a task. | The scheduling entity is the shift. | SCH-001 | Yes |
| SCH-002 | A supervisor creates a recurring cleaning schedule. | Recurrence is days and effective dates on the shift. | No generated instance table exists. | SCH-002 | Yes |
| SCH-003 | The system generates recurring shifts or tasks. | Merged into SCH-002. | Generation would invent rows the model does not have. | SCH-002 | Yes |
| SCH-004 | A supervisor creates a cleaning task. | Removed. | No task entity. | None | Yes — confirm removal |
| SCH-005 | A supervisor assigns a task to a cleaner. | Removed. | Cleaner assignment is SITE-006. | SITE-006 | Yes — confirm removal |
| SCH-006 | A cleaner views their assigned schedules and tasks. | Tasks removed from the outcome. | The cleaner sees assignments and shifts. | SCH-006 | Yes |
| SCH-007 | A cleaner starts a task. | Removed. | Presence starts at ATT-001. | ATT-001 | Yes — confirm removal |
| SCH-008 | A cleaner completes a task. | Removed. | There is no task completion record. | None | Yes — confirm removal |
| SCH-009 | A cleaner reports an incomplete task. | Removed. | No incomplete-task state exists. | None | Yes — confirm removal |
| SCH-010 | A supervisor reschedules a task. | Edits a future ShiftSchedule. | Past attendance keeps its snapshot. | SCH-010 | Yes |
| SCH-011 | A supervisor reassigns a task. | Merged into ending one assignment and creating another. | That is SITE-007 plus SITE-006. | SITE-006, SITE-007 | Yes |
| SCH-012 | A supervisor cancels a task or shift. | Cancels a ShiftSchedule. | ScheduleStatus already includes CANCELLED. | SCH-012 | Yes |
| SCH-013 | A supervisor verifies completed work. | Removed as a generic task step. | Verification that is specified lives in inspections. | QLT-009 | Yes — confirm removal |
| ATT-003 | A cleaner starts a break. | Removed. | Attendance has no break state. | None | Yes — confirm removal |
| ATT-004 | A cleaner ends a break. | Removed with ATT-003. | Attendance is check-in and check-out only. | None | Yes — confirm removal |
| ATT-006 | The system detects missed check-ins or check-outs. | Narrowed to a checkout reminder. | The proposal forbids automatic checkout and missed-time correction. | ATT-006 | Yes |
| ATT-008 | A cleaner requests an attendance correction. | Removed. | Proposal Version 7 removed manual corrections. | None | Yes — confirm removal |
| ATT-009 | A supervisor approves or rejects a correction. | Removed with ATT-008. | No correction entity was put in the schema. | None | Yes — confirm removal |
| ATT-010 | A supervisor reviews employee timesheets. | Changed to read-only attendance review by owner or supervisor. | There is no timesheet approval. | ATT-010 | Yes |
| ATT-011 | An authorised user exports attendance records. | Deferred. | Export is not specified. | ATT-011 | Yes — Q-019 |
| PUB-003 | A reporter attaches photographs to a report. | Upload follows the report and uses the public capability. | The public login cannot use the staff file API. | PUB-003 | Yes — Q-020 |
| PUB-006 | An authorised employee views incoming reports. | Owner and site supervisor only. | Reception is not given this queue. | PUB-006 | Yes |
| PUB-007 | A receptionist assigns a report to a supervisor. | The site supervisor is set from the site. | The candidate actor is not in the proposal. | PUB-007 | Yes |
| PUB-009 | A cleaner resolves a reported issue. | Cleaner updates progress and evidence. Terminal status is PUB-010. | Dismissal is a supervisor action. | PUB-009 | Yes |
| PUB-010 | A supervisor updates the report status. | Includes resolve and dismiss with a reason. Reopen removed. | Those are the terminal statuses in the proposal. | PUB-010 | Yes |
| PUB-011 | A supervisor closes or reopens a report. | Merged into PUB-010. Reopen dropped. | No reopen status exists. | PUB-010 | Yes |
| PUB-012 | The system notifies the reporter of resolution, where applicable. | Deferred. | Operational email to a reporter is not approved. | PUB-012 | Yes — Q-014 |
| EQP-004 | An authorised user assigns equipment to a site. | Merged into registration. | Site is required when the equipment row is created. Later movement is EQP-010. | EQP-001, EQP-010 | Yes |
| EQP-005 | An authorised user assigns equipment to an employee. | Removed. | No employee-equipment assignment exists. | None | Yes — confirm removal |
| EQP-007 | A supervisor schedules equipment maintenance. | Removed. | Repair scheduling is outside Release 1. | EQP-009 | Yes — confirm removal |
| EQP-008 | The system identifies overdue maintenance. | Removed. | There is no maintenance schedule. | None | Yes — confirm removal |
| EQP-009 | An authorised user records completed maintenance. | Changed to marking a fault DONE. | The fault lifecycle is PENDING or DONE. | EQP-009 | Yes |
| EQP-010 | An authorised user transfers equipment between sites. | Transfer stays inside the business and keeps the QR identity. | The permanent label is not recreated. | EQP-010 | Yes |
| EQP-011 | An authorised user retires equipment. | Sets condition RETIRED and keeps the row. | Deletion is not allowed. | EQP-011 | Yes |
| SUP-004 | An authorised user records incoming stock. | Removed. | Stock is outside the initial supply workflow. | None | Yes — confirm removal |
| SUP-006 | A supervisor approves or rejects a supply request. | Also covers quantity amendment and changes requested. | The proposal requires original and approved quantities. | SUP-006 | Yes |
| SUP-007 | An authorised user dispatches supplies. | Removed. | No dispatch state exists. | None | Yes — confirm removal |
| SUP-008 | A cleaner confirms receipt of supplies. | Removed. | Physical delivery is outside the product. | None | Yes — confirm removal |
| SUP-009 | The system updates inventory following stock movements. | Removed. | The catalogue is not an inventory balance. | None | Yes — confirm removal |
| SUP-010 | The system identifies low stock. | Removed with the inventory stories. | No quantity-on-hand field exists. | None | Yes — confirm removal |
| SUP-011 | An authorised user reviews supply consumption. | Removed. | Consumption reporting depends on excluded stock movements. | None | Yes — confirm removal |
| MSG-001 | A user starts a direct conversation. | Reuse the existing pair instead of always inserting. | Participant-set identity is unique per business. | MSG-001 | Yes |
| MSG-002 | An authorised user creates a group conversation. | A group is a fixed participant set, not an editable room. | Participants cannot be added later. | MSG-002 | Yes |
| MSG-003 | An authorised user manages conversation participants. | Removed. | Version 10 forbids changing the set. Hide is MSG-013. | MSG-013 | Yes — confirm removal |
| MSG-005 | A user sends a message attachment. | Routed through the private file pipeline. | Message bytes are not stored in PostgreSQL. | MSG-005 | Yes |
| MSG-007 | A user reads a message. | Opening the conversation marks unseen incoming messages read. | Version 10 does not use a separate per-message read button as the rule. | MSG-007 | Yes |
| MSG-008 | The system updates unread message counts. | Changed to the conversation-level unseen flag plus MessageRead. | Version 10 says this is not a per-user unread count. | MSG-008 | Yes |
| MSG-009 | A user edits a message, if permitted. | Sender only, and only before seenAt. | The candidate condition is now explicit. | MSG-009 | Yes |
| MSG-010 | A user deletes a message, if permitted. | Logical delete by the sender before the message is seen. | The row remains. | MSG-010 | Yes |
| MSG-011 | A business owner publishes an announcement. | Removed. | No announcement entity or workflow. | None | Yes — confirm removal |
| MSG-012 | The system delivers new messages and message notifications. | Split the realtime event from persisted notifications. | WebSocket is not the source of truth. Notifications are NTF-001. | MSG-012, NTF-001 | Yes |
| QLT-002 | A supervisor updates an inspection checklist. | A new version is issued. The old version remains. | Historical inspections point at the version used. | QLT-002 | Yes |
| QLT-003 | A supervisor schedules a site inspection. | Changed to starting an inspection by scanning the site QR. | No inspection appointment entity exists. | QLT-003 | Yes — Q-004 |
| QLT-004 | A supervisor conducts an inspection. | Includes recording the item results. | QLT-005 was the same write. | QLT-004 | Yes |
| QLT-005 | A supervisor records inspection results. | Merged into QLT-004. | Results are part of conducting the inspection. | QLT-004 | Yes |
| QLT-006 | A supervisor uploads inspection photographs. | Uses the private attachment pipeline. | Files are not stored in the database. | QLT-006 | Yes |
| QLT-007 | A supervisor assigns corrective actions. | Assigns a responsible cleaner on the item. | There is no separate action entity. | QLT-007 | Yes |
| NTF-002 | A user views their notifications. | Basic plan has contextual alerts and no centre. | The centre is a paid channel. | NTF-002 | Yes — Q-011 |
| NTF-005 | A user updates notification preferences. | Per business, and required types cannot be disabled. | Preferences are not global. | NTF-005 | Yes |
| NTF-006 | The system sends scheduled reminders. | Narrowed to the attendance checkout reminder. | No general reminder product is specified. | NTF-006 | Yes — Q-017 |
| NTF-007 | The system delivers email or push notifications where enabled. | Push is Professional only. Operational email waits. | Version 10 does not confirm operational email. | NTF-007 | Yes — Q-003 |
| RPT-001 | A business owner views their business dashboard. | Defined as the operational panels in Proposal Version 7 section 9. | It is not a generic analytics product. | RPT-001 | Yes |
| RPT-002 | A supervisor views their site dashboard. | Limited to assigned sites and the same panels. | Supervisors do not see the whole business. | RPT-002 | Yes |
| RPT-003 | A cleaner views their personal dashboard. | Defined as that cleaner's own work lists. | It is not a management dashboard. | RPT-003 | Yes |
| RPT-004 | An authorised user generates an attendance report. | Merged into the dashboards. | ATT-010 and the dashboard panels already show attendance. | RPT-001, RPT-002, ATT-010 | Yes |
| RPT-005 | An authorised user generates a cleaning performance report. | Removed. | No performance measure is defined. | None | Yes — confirm removal |
| RPT-006 | An authorised user generates an equipment report. | Merged into the fault panels. | Fault status is already a dashboard panel. | RPT-001, RPT-002 | Yes |
| RPT-007 | An authorised user generates a supply consumption report. | Removed. | Consumption is outside the approved supply scope. | None | Yes — confirm removal |
| RPT-008 | An authorised user generates a complaint resolution report. | Merged into the public-report panels. | Status lists are the specified view. | RPT-001, RPT-002 | Yes |
| RPT-009 | An authorised user generates an inspection report. | Merged into inspection history on the dashboards. | QLT-010 is the detailed history. | RPT-001, RPT-002, QLT-010 | Yes |
| RPT-010 | An authorised user filters and exports reports. | Filtering stays inside the dashboards. Export is deferred. | Export is not specified. | RPT-010 | Yes — Q-019 |
| ADM-001 | A platform administrator views registered businesses. | Deferred. | No safe cross-tenant actor exists. | ADM-001 | Yes — Q-010 |
| ADM-002 | A platform administrator views subscription information. | Deferred. | Use Stripe until Q-010 is decided. | ADM-002 | Yes — Q-010 |
| ADM-003 | A platform administrator manages subscription plans. | Deferred. | Plans are an enum, not managed rows. | ADM-003 | Yes — Q-010 |
| ADM-004 | A platform administrator manages plan-level features. | Deferred. | No feature catalog is specified. | ADM-004 | Yes — Q-011 |
| ADM-005 | A platform administrator manages tenant-specific feature overrides. | Deferred. | No override model is specified. | ADM-005 | Yes — Q-011 |
| ADM-006 | A platform administrator suspends a business. | Deferred. | Owner deactivation is BUS-007. | ADM-006 | Yes — Q-010 |
| ADM-007 | A platform administrator reactivates a business. | Deferred with ADM-006. | No platform actor exists. | ADM-007 | Yes — Q-010 |
| ADM-008 | A platform administrator reviews platform health. | Merged into SYS-009. | Health is an operator check, not a tenant-admin screen. | SYS-009 | Yes |
| ADM-009 | An authorised administrator reviews audit records. | Split. Tenant audit stays here. Cross-tenant audit is ADM-010. | A business owner can read their own audit rows. A platform view cannot. | ADM-009, ADM-010 | Yes — Q-010 for ADM-010 |
| SEC-007 | A user requests access to their personal information. | Deferred. | No privacy procedure is approved. | SEC-007 | Yes — Q-012 |
| SEC-008 | A business owner requests business data export. | Deferred. | No export package is defined. | SEC-008 | Yes — Q-012 |
| SEC-009 | A user requests account deletion. | Deferred. | Deletion conflicts with retained history. | SEC-009 | Yes — Q-012 |
| SEC-010 | The system enforces approved data retention and deletion policies. | Deferred. | The retention periods are not approved. | SEC-010 | Yes — Q-012 |
| SYS-006 | The system runs scheduled maintenance operations. | Limited to upload cleanup, orphan blobs, and outbox retention. | Other maintenance would be new scope. | SYS-006 | Yes |
| SYS-007 | The system creates database backups. | Changed to Azure-managed backups, not application code. | Version 10 assigns backups to the managed service. | SYS-007 | Yes |
| SYS-008 | An authorised operator restores data from a backup. | Changed to an operational rehearsal, not a product screen. | Restore is not a tenant feature. | SYS-008 | Yes |

## Stories added

| New ID | Proposed story | Reason | Owner approval |
| --- | --- | --- | --- |
| EQP-012 | Reprint an equipment QR with the same permanent token. | Version 10 section 7.3 requires reprint without a site replacement record. The candidate list had no story for it. | Confirm inclusion |
| SUP-012 | Receptionist reads approved supply requests only. | Proposal Version 7 section 3 and Version 10 section 8.2 require this visibility. It was only implied by SUP-006. | Confirm inclusion |
| MSG-013 | A participant hides a conversation for themselves. | Version 10 section 20.2 specifies historyHiddenAt. MSG-003 was the wrong story for that behaviour. | Confirm inclusion |
| MSG-014 | A participant searches visible message text. | Version 10 section 17 specifies search of message text, not participant names. | Confirm inclusion |
| NTF-009 | Create default notification preferences when a membership is created. | Version 10 section 18.3 requires those rows. No candidate story created them. | Confirm inclusion |
| TEC-001 | Add the missing Version 10 database constraints. | The business migration created tables and ordinary unique indexes. Partial unique indexes, checks, and attendance immutability are still absent. | Confirm inclusion. Implementation waits for a later approved migration. |
| TEC-002 | Separate runtime database logins and pools. | client.ts keeps one client per process. The API, worker, and public report cannot share that client. | Confirm inclusion |
| TEC-003 | Add API, worker, and PWA shells. | Version 10 section 27 names those processes. apps/ contains only a placeholder readme. | Confirm inclusion |
| ADM-010 | Platform-wide audit review, split from ADM-009. | The original story mixed a legal tenant read with an unsafe cross-tenant read. | Yes — Q-010. Not included in Release 1 unless the administrator decision changes. |

## How the counts add

- Candidate stories reviewed: 185.
- Retained without modification: 63.
- Modified in place: 65.
- Merged: 11.
- Split: 1.
- Removed: 28.
- Deferred: 17.
- 63 + 65 + 11 + 1 + 28 + 17 = 185.
- Change-log rows for original stories: 122 (every story that was not retained).
- Added stories: 9, including ADM-010 from the split.
- Candidate-review backlog was 155. AUTH-013 brings the proposed backlog to 156.
- Merged and removed stories are excluded from that total.

## Product-owner decisions applied

Q-001 through Q-020 were approved on 5 December 2026. The historical rows above are the original candidate review. This section records what those decisions changed in the backlog.

| Story | Change from the decision | Release |
| --- | --- | --- |
| AUTH-001, AUTH-002, AUTH-003, AUTH-007, AUTH-008 | Refined for registration, verification, and password reset. No longer blocked. | Release 1, authentication phase |
| AUTH-013 | Added. Invalidates used or expired account tokens. | Release 1, authentication phase |
| AUTH-004, AUTH-012, BUS-005, SEC-001 | Login and every protected request check account status, active role, business status, and subscription. | Release 1 |
| AUTH-011 | Deferred. A business owner cannot suspend a global account, and Release 1 has no other actor for that action. | Deferred |
| BUS-001, SUB-002, SUB-003, SUB-004, SUB-005, SUB-016 | Onboarding transaction includes an incomplete subscription. Stripe stays outside the transaction. Unknown Stripe statuses are not active. | Release 1 |
| EMP-008, EMP-010 | Moved from deferred to Release 1. Role replacement and additional-role invitation. Reactivation reuses the UserRole row. | Release 1 |
| EMP-010, corrected 6 December 2026 | The owner clears `UserRole.deactivatedAt` directly. An invitation is not sent again for a role the person already holds. Invitations remain only for a new role. | Release 1 |
| EMP-009 | Deactivates one role only. Requires a later UserRole status column. | Release 1 |
| BUS-006, PUB-012, ATT-011, RPT-010, ADM-001 to ADM-007, ADM-010, SEC-007 to SEC-010 | Remain deferred. The decisions confirm that outcome. | Deferred or Release 2 for exports |
| SITE-010, SITE-011, PUB-004 | Active physical copies share one site token. The current one-row token check must change. | Release 1 |
| PUB-003, SEC-006 | One public form, report first, scoped upload second, retry without a duplicate report. | Release 1 |
| SUB-014 | Central TypeScript entitlement service. Only notification-centre and push differences. | Release 1 |
| NTF-001, NTF-005, NTF-006, NTF-007, NTF-009 | Approved eight-type catalogue. No operational email or SMS. | Release 1 |
| SUP-012, SUB-009, SUB-015 | Reception sees every approved request. Billing portal is owner-only. | Release 1 |

No previously retired identifier was reused. No story was merged or removed by these decisions.

## Decisions on 6 December 2026

Q-021 through Q-024 were approved. Q-025 and Q-026 were opened for numbers that Version 10 does not give.

| Story | Change from the decision | Release |
| --- | --- | --- |
| SUB-001 | Price ids stay in environment configuration. Development and production cannot share test keys or sandbox prices. | Release 1 |
| AUTH-002, AUTH-003, AUTH-007, AUTH-008, AUTH-013 | Lifetimes are 86400, 3600, and invitation 604800 seconds, stored on the row at issue. Hash, single-use, replacement, and session revocation are acceptance criteria. | Release 1. Coding waits for the AccountToken migration. |
| PUB-003, EQP-006, QLT-006, QLT-008, SEC-006 | One public photograph, 5 MiB, JPEG/PNG/WebP by file content. Client prepares the image. The worker still makes the Version 10 thumbnail and does not recompress the original. | Release 1 |
| SEC-011 | Added. PWA preparation. Blocked on Q-025. | Release 1 |
| TEC-004 | Added. One startup validator for the API and worker. No new configuration package. | Release 1 |
| SYS-006 | Outbox 30 days and processed identifiers 90 days stay. Pending-upload and orphan grace are Q-026, so the story is blocked. | Release 1 |
| PRV-001, PRV-002, PRV-003, PRV-004 | Added. Privacy assessment, policy, retention policy, and operator procedure are launch requirements. | Release 1 launch, not Increment 0 |
| SEC-007, SEC-008, SEC-009, SEC-010 | Stay deferred. Q-024 does not bring self-serve export or automated deletion into Release 1. | Deferred |

No previously retired identifier was reused. No story was merged or removed. The backlog moved from 156 to 162.

## Registration correction and Q-025, Q-026 on 6 December 2026

| Story | Change from the decision | Release |
| --- | --- | --- |
| AUTH-001, BUS-001 | A completed registration creates the User and at least one business membership in one transaction. The earlier sequence that saved a User before a business is withdrawn. | Release 1, Increment 1 |
| AUTH-004 | Sign-in when every role is inactive is Q-027 and is not decided. | Release 1 |
| SEC-011, SEC-006, PUB-003 | Q-025 numbers are approved. SEC-011 is no longer blocked. | Release 1 |
| SYS-006 | Q-026 durations are approved. SYS-006 is no longer blocked. | Release 1 |

No story was added or removed. The backlog stays 162. Blocked stories return to zero. Q-027 does not block the whole of sign-in.

## DB-01 through DB-10 and Q-027 on 6 December 2026

| Story | Change from the decision | Release |
| --- | --- | --- |
| AUTH-004 | Q-027 is resolved. A user with no active role cannot sign in. The stated message is shown after the password check. The User row stays. | Release 1 |
| AUTH-012 | A deactivated role fails on the next request, including an unexpired access token. | Release 1 |
| EMP-004 | Acceptance can create the first role or clear `deactivatedAt` on the existing row. It does not require an operational sign-in. | Release 1 |
| EMP-008 | Add-role and replace-role invitations stay. Direct reactivation is removed from this story. | Release 1 |
| EMP-010 | The 6 December direct-clear correction is withdrawn. Restoring a role requires a new invitation. Acceptance reuses the row. | Release 1 |
| SITE-010, SITE-011, PUB-001, PUB-004 | A QRLabel is one logical site identity. Printed copies are not rows. `tokenHash` is globally unique. One ACTIVE label per site. `submit_public_report` is not rewritten. | Release 1 |
| PUB-003 | The photograph limit stays. The story is blocked on Q-028 because a public token plus a report id is not yet shown to satisfy Q-020. | Release 1 |

No story was added or removed. The backlog stays 162. Blocked stories: PUB-003 only. Not started falls from 50 to 49. Foundation present stays 95. Deferred stays 17.

## Q-028 Option C on 6 December 2026

| Story | Change from the decision | Release |
| --- | --- | --- |
| PUB-003 | No longer blocked. A signed upload token binds the photograph to the new report. The token is not stored. One anonymous attachment row is enforced by a partial unique index that is not migrated yet. | Release 1 |
| PUB-009 | A cleaner completion photograph sets `uploadedByUserId` and is outside that index. No staff photograph count is added. | Release 1 |
| SEC-006, TEC-004 | The backend verifies the signature before the restricted function. `UPLOAD_TOKEN_SIGNING_KEY` is a server secret. | Release 1 |

No story was added or removed. The backlog stays 162. Blocked stories return to zero. Not started returns to 50. Foundation present stays 95. Deferred stays 17.

## Photograph maximum, text messages, and one QR replacement on 6 December 2026

| Story | Change from the decision | Release |
| --- | --- | --- |
| PUB-003, PUB-009, EQP-006, QLT-006, QLT-008 | A photograph set allows one, two, or three photographs. The parent record is saved first. Each photograph uses its own signed token. The one-row public index is withdrawn. | Release 1 |
| MSG-005 | Messages are text only. The story is deferred and its priority is P3. | Deferred |
| SITE-011 | A site may have only one PENDING QR replacement. | Release 1 |
| PRV-003 | No immediate work. It remains a production-launch document. | Release 1 launch, not current |

No story was added or removed. The backlog stays 162. Release 1 is 144. Deferred is 18. Not started is 49. Foundation present stays 95. Blocked stays zero. Priorities are P0 24, P1 112, P2 8, and P3 18. Stripe stays in the sandbox.
