# Development progress

## Supervisor dashboard redesign

Status: implemented locally on 2 January 2027. Not committed.

The Supervisor Home page now uses the illustrated welcome banner, tinted quick-action cards, and bordered My sites, Cleaners, Quick stats, and Recent activity sections. The supplied supervisor illustration is stored as `supervisor-dashboard-banner.png` and is passed into a shared welcome banner. Greeting text stays dynamic, including the existing morning, afternoon, and evening wording. Dashboard counts, site and cleaner lists, recent activity, QR, supplies, faults, and inspections still use the existing APIs and navigation. Owner, Receptionist, and Cleaner dashboards were not redesigned. No API, permission, or database change was added.

## Site header banner redesign

Status: implemented locally on 1 January 2027. Not committed.

The shared site header now uses the approved pale-mint banner, larger building icon, vertical separator, status beside the site name, address, and a code badge underneath. The supplied commercial-building illustration is stored as `site-banner-building.webp` and sits at the bottom-right of the banner for Owner, Supervisor, Receptionist, and Cleaner. Edit site and the site actions menu stay above the illustration. Cleaners still see Assigned site and no management buttons. No API, permission, or database change was added.

## Management Sites redesign

Status: implemented locally on 1 January 2027. Not committed.

Owner, Supervisor, and Receptionist Sites pages now share the cleaner My sites visual language. Search, status filter, site cards, the pale-mint entity header, the existing building illustration, summary cards, site information, shifts, and site actions use the shared board and overview components. Management titles, tabs, edit and menu actions, and role permissions are unchanged. Supervisors still cannot assign or invite supervisors. Receptionists still cannot replace site QR codes. Switching sites keeps the current tab. No API, permission, or database change was added. The sites list still returns the supervisor name only, so the information panel shows that name without a supervisor email.

## Cleaner My sites header illustration

Status: implemented locally on 1 January 2027. Not committed.

The cleaner My sites detail header now uses the supplied mint building illustration instead of the earlier geometric buildings. The shared `EntityHeader` accepts an optional decorative illustration, keeps the artwork visible on phone, tablet, and desktop layouts, and reserves space so the site name, address, status, and site code stay readable. The production asset is a transparent WebP stored under `apps/frontend/src/assets/illustrations/`. Light and dark header treatments use the existing theme tokens. No API, permission, or database change was added. QR-only check-in is unchanged.

## Cleaner My sites Overview redesign

Status: implemented locally on 1 January 2027. Not committed.

The cleaner My sites Overview now uses a pale-mint site header, pastel summary cards, a two-column Site information panel on wider screens, and a stacked information and action layout on phones. Contact supervisor opens the existing Messages page and preselects the assigned supervisor. Request supplies and Report a fault still open the existing workflows with the selected site. Assigned shifts now include the supervisor user id so messaging can target that person. No database migration was added. QR-only check-in is unchanged.

## Cleaner My sites redesign and QR-only check-in

Status: implemented locally on 1 January 2027. Not committed.

The cleaner My sites page is now a site-based master-detail board. Assigned sites appear once, with search and current or previous filters. Overview, Shifts, Tasks, History, and More use the selected site, and switching sites keeps the current tab. Manual site-code check-in was removed from My sites, History, the scanner fallback, and desktop Home. Cleaner check-in still requires a valid QR token. A request that sends only a site id, site code, assignment id, or shift id is rejected. Check-out remains on Home. No database migration was added.

## Preserve the selected Sites tab when switching sites

Status: implemented locally on 1 January 2027. Not committed.

Selecting another site on Sites or My sites keeps the current tab. The detail panel then shows that tab's data for the newly selected site. Overview remains the default when the page opens without a tab. A supervisor who cannot open Supervisors falls back to Overview. No API or database change was added.

## Receptionist site QR replacement restriction

Status: implemented locally on 1 January 2027. Not committed.

Receptionists may view, download, and print an existing site QR code. They cannot start, confirm, cancel, or otherwise perform a site QR replacement. The shared Sites QR tab hides the replace, confirm, and cancel actions for a receptionist and keeps the existing code view. The API reads the role from the authenticated membership. `/sites/qr/replace`, `/sites/qr/replacements/confirm`, and `/sites/qr/replacements/cancel` return HTTP 403 for a receptionist before any QR token, replacement row, or replacement audit event is written. Owner and assigned supervisor replacement is unchanged. No database migration was added.

Approved business rule: Receptionists may access existing site QR codes for authorized operational purposes but must not initiate, confirm, cancel or otherwise perform site QR code replacement operations.

## Page-level operation notifications

Status: implemented locally on 1 January 2027. Frontend typecheck passed. Desktop, tablet, and phone layouts were checked in a local browser, including a signed-in Sites save. Not committed.

Owner, Supervisor, and Receptionist operation feedback now uses one page-level banner. It sits below the page heading and page actions, and above the main content. The Sites save message no longer sits in the selected site header. Success, error, warning, and information share `AnnouncementBanner` with `appearance="page"`, and `PageNotificationHost` places the current message. Success dismisses after about five seconds and pauses while hovered or focused. Errors stay until dismissed or replaced. Contextual inactive-site announcements, form validation, confirmation dialogs, and the notification centre stay where they were. No API, permission, or database change was added. The standard is recorded in `docs/UI_PAGE_NOTIFICATIONS.md`.

## Site supervisor assignment

Status: implemented locally on 1 January 2027. Not committed.

Owners and receptionists can assign and replace the supervisor for a site from the Sites Supervisors tab. The tab is shared and follows Overview, Shifts, Assignments, QR code, and Cleaners. Supervisors and cleaners do not see the management tab. A supervisor who creates a site is assigned automatically from the authenticated session, in the same transaction. A generic site update cannot change the supervisor. Replacement keeps the site, shifts, cleaner assignments, and attendance records. Audit events distinguish an initial assignment, a replacement, and an automatic assignment during site creation. No database migration was added. Supervisor assignment notifications were not added because Release 1 keeps the approved eight notification types.

## Receptionist navigation update

Status: implemented locally on 1 January 2027 and browser-verified. Not committed.

The receptionist sidebar now uses this order: Dashboard, Sites, Supervisors, Cleaners, Staff invitations, Attendance, Supply requests, Supplies catalogue, Cleaning reports, Equipments, Inspection history, Audit history, and Messages. Settings stays at the bottom. Mobile primary navigation remains Home, Requests, Catalogue, Staff, and More. The More sheet lists the remaining destinations in sidebar order and keeps Settings above Log out. After an explicit approval to give the receptionist the same page actions the owner has on those newly listed pages, the existing Sites, employee, attendance, reports, equipment, inspection, and audit pages and APIs were reused. Billing, Business settings, the owner dashboard, unapproved supply-request review, and receptionist invitations remain blocked. The receptionist Home layout was not redesigned.

Verified locally: exact sidebar order, Settings anchored on a short desktop screen with independent nav scrolling, each destination opening its existing page, mobile More order, owner sidebar unchanged, and receptionist API access to the newly opened lists while `/supplies/requests`, `/dashboard`, and `/invitation/receptionist` still return 403.

## Receptionist dashboard and operational workspace

Status: implemented locally on 1 January 2027 and browser-verified. Not committed.

The receptionist now has a dedicated CleanProf workspace. Home greets the signed-in receptionist, then shows approved-request, catalogue, invitation, and message actions, approved supply-request previews, catalogue previews, staff invitations, authorised statistics, and recent activity. Desktop navigation was later expanded by the receptionist navigation update. Mobile navigation is Home, Requests, Catalogue, Staff, and More. Counts and previews come from `/dashboard/reception`. Approved requests come from `/supplies/approved` and stay limited to `APPROVED`. Catalogue create, edit, activate, and deactivate reuse the existing owner and receptionist catalogue APIs. Cleaner and supervisor invitations reuse the existing invitation workflow. Receptionist invitations remain owner-only. No database migration, fulfilment status, or new notification type was added. Approved supply-request notifications now also reach active receptionists through the existing `SUPPLY_REQUEST_DECIDED` type.

Verified locally: receptionist sign-in, greeting, real catalogue preview and statistics, empty approved-request and invitation states, catalogue master-detail, invitation forms without receptionist or owner invite actions, desktop sidebar, icon sidebar at 1024px, mobile bottom navigation, More sheet, and no horizontal overflow at 390px. Direct API checks confirmed receptionist access to the dashboard, approved requests, catalogue, and staff invitations, and rejection of unapproved request lists, request decisions, sites, employees, reports, equipment, attendance review, receptionist invitations, owner dashboards, and audit history. Supply fulfilment remains unimplemented.

## Cleaner QR-first attendance

Status: implemented locally on 20 December 2026 and browser-verified. Not committed.

A signed-in cleaner without open attendance opens the Scan QR screen on a phone-sized layout below 768px. Desktop and tablet cleaner layouts do not show the camera scanner or a Scan QR navigation item. Desktop check-in uses the printed site code on My sites. A successful in-app scan or printed site code checks the cleaner in through the existing `/attendance/check-in` POST and then opens the active-shift Home. Home shows the stored check-in time, snapshotted duration, live countdown, assigned report and inspection counts, quick actions, and the next eligible shift. Check-out uses the existing `/attendance/check-out` POST and opens the completed-shift summary. Opening the printed `/report/{token}` page while signed in as a cleaner checks in with the same POST. A signed-out visitor still sees the public cleaning-report form and can choose Cleaner sign in. Owner and supervisor QR behaviour is unchanged. No database migration was added.

The check-in service now restores an existing open attendance when the same site is scanned again, refuses a second site while already checked in, and asks the cleaner to choose when more than one eligible shift matches. Camera scanning uses the rear camera where the browser allows it. Plain HTTP LAN access is not a secure camera context, so manual site-code entry remains available.

Verified locally: phone-sized cleaner entry opens Scan QR, desktop cleaner entry opens Home with no scanner, manual code check-in, active-shift countdown, check-out summary, Go to Home staying on the not-checked-in Home, signed-in native QR check-in, public report form with Cleaner sign in, unauthenticated Cleaner sign in resuming the saved QR context, owner QR landing leaving attendance unchanged, and tablet and desktop cleaner Home. The localhost scanner opened a live camera stream. A physical site QR was not scanned, and camera permission on a real phone was not exercised. Frontend typecheck and production build passed. There is no frontend lint script.

## Supervisor Home dashboard

Status: implemented locally on 20 December 2026 and browser-verified. Not committed.

Supervisor Home is now a daily operations dashboard. It greets the supervisor by local time and first name, then shows quick actions, assigned sites, assigned cleaners, live statistics, and recent authorised activity. Site and cleaner cards open the existing My sites and Cleaners detail views. Quick actions open the existing Inspections, Supplies, and Equipment pages. Scan QR opens the existing supervisor inspection site-code workflow and does not start cleaner check-in or check-out. Counts come from `/sites/list`, `/employees`, `/sites/shifts/list`, `/dashboard/sites`, `/attendance/review`, `/reports`, and `/inspections/history`. No database, role, or permission change was made.

The supervisor mobile header uses the navy shell, CleanProf mark, notification bell, and initials avatar. The unread indicator appears only when unread notifications exist. Tablet and desktop keep the established hamburger and sidebar. Supervisor bottom navigation remains Home, My sites, Attendance, Cleaners, and More.

Verified locally: greeting, real site and cleaner previews, View all, site and cleaner detail navigation, quick actions, live statistics, check-in activity, owner Home remaining on the previous dashboard, no horizontal overflow at 320px, 375px, 390px, and 430px, tablet shell at 768px, icon sidebar at 1024px, and expanded sidebar from 1280px. Camera QR scanning is not available. Profile photographs remain initials because the employee list does not return a photograph. Supply-request and equipment-fault lists do not return timestamps, so those events are not shown in recent activity. There is no dedicated activity page, so Recent activity has no View all link.

## Role-based mobile bottom navigation

Status: implemented locally on 20 December 2026 and browser-verified. Not committed.

Owner, supervisor, and cleaner workspaces now share one mobile bottom navigation below 768px. The existing hamburger remains from 768px to 1023px, the icon-only sidebar remains from 1024px to 1279px, and the expanded sidebar remains from 1280px. Sidebar, bottom navigation, and the More sheet consume the same role navigation configuration. Sign-in and public QR report pages keep their existing navigation. Receptionist mobile navigation was added later with the receptionist workspace.

Owner primary items are Home, Sites, People, Reports, and More. Supervisor primary items are Home, My sites, Attendance, Cleaners, and More. Attendance replaces Scan QR because no authorised supervisor QR scanning workflow exists. Cleaner primary items are Home, My sites, Scan QR, History, and More. The cleaner Scan QR action reuses the existing CheckIn and CheckOut site-code workflow. Camera scanning is not available yet, and the public QR cleaning-report workflow was not changed.

The mobile bar uses the navy sidebar colour, rounded top corners, a green active pill, and a circular emerald Scan QR action for the cleaner. Supervisor still uses Attendance in the centre slot because no authorised supervisor QR scanning workflow exists.

Verified locally: role-specific items and destinations, More sheet destinations, account settings, and logout, active state for nested site tabs and More destinations, Escape dismissal and focus restore, existing invalid site-code check-in error, no bottom navigation on sign-in or public report pages, no horizontal overflow, and the established tablet and desktop shells. Playwright is not configured. Frontend typecheck and production build passed. There is no frontend lint script. Browser screenshots of the full mobile viewport were cropped above the bottom bar, so the bar was confirmed from live measurements and the accessibility tree.

## Supervisor Cleaners management interface

Status: implemented locally on 20 December 2026 and browser-verified. Not committed.

The supervisor Cleaners page now uses the same master-detail pattern as My sites. A supervisor can select an assigned cleaner and open overview, assignments, read-only attendance, quality, and the existing reports, supply, and equipment modules filtered to that cleaner. Direct messaging reuses the existing conversation endpoint. Invitation, assignment, pause, resume, and end actions reuse the existing APIs. Assignment changes made on Cleaners appear on My sites, and My sites changes appear on Cleaners. No database, role, or permission change was made.

Verified locally: cleaner search and status filter, invitation send with pending resend and revoke, overview counts from live data, assignment pause and resume across both pages, read-only attendance, quality and More empty states, direct messaging, desktop split layout from 1280px, compact list and details below 1280px, and no horizontal overflow at 320px. Profile photographs remain initials because the employee list does not return a photograph. A supervisor still sees only cleaners with a current assignment on a supervised site. The existing assignment form still cannot change dates on an already assigned cleaner, because that cleaner is treated as already assigned. No dedicated assignment-date update endpoint exists.

## Stage 1 — Local PostgreSQL development environment

Status: implemented and verified locally on 29 November 2026. Not committed. Not pushed.

### Completed work

- Read the Version 10 entity data model and data dictionary (50 pages).
- Inspected the private Origin repository `abey-bruck/clean-site-ops`. Its default branch contains only `DATA_MODEL_ARCHITECTURE_REVIEW.md` (review dated 10 November 2026). It does not contain a Stage 1 monorepo, so this workspace was built here instead of cloned.
- Created the pnpm workspace, strict TypeScript base configuration, and PostgreSQL 17 Docker environment.
- Built the image, started the container, and verified health, connectivity, and persistence.
- Left the operational database with no application tables.

### Pinned versions

| Component | Pinned version | Verified on this machine |
| --- | --- | --- |
| PostgreSQL | Official image `postgres:17.12` (`sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9`) | Server reports `17.12 (Debian 17.12-1.pgdg13+1)` |
| Docker Engine | Docker Desktop 29.8.2, Linux containers | Used for the build and run |
| Docker Compose | v5.6.0 | `docker compose config --quiet` succeeded |
| Node.js | 26.13.1 LTS | Installed with nvm and set as the active default. The previous default was 20.20.2 (end of life). |
| pnpm | 12.23.0 | `pnpm install` completed |
| TypeScript | 7.0.2 | Installed as a root dev dependency. No TypeScript sources exist yet, so the base config is not compiled by itself. |

Azure Database for PostgreSQL Flexible Server is the production target. The local server stays on PostgreSQL 17. Azure manages its own minor version. Local settings checked after initialization: UTF-8 encoding, data checksums on, password encryption `scram-sha-256`.

### Files created

- `.dockerignore`
- `.env.example`
- `.gitattributes`
- `.gitignore`
- `.env` (local only, ignored by Git)
- `README.md`
- `apps/README.md`
- `docker-compose.yml`
- `docs/DEVELOPMENT_PROGRESS.md`
- `infrastructure/postgres/Dockerfile`
- `infrastructure/postgres/.dockerignore`
- `infrastructure/postgres/init/README.md`
- `infrastructure/postgres/scripts/check-host-connection.sh`
- `infrastructure/postgres/scripts/db-check.ps1`
- `package.json`
- `packages/README.md`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `tsconfig.base.json`

Not created, because they would be empty placeholders before their stage:

- `packages/database` Prisma schema, client, and migrations
- `docs/DATABASE_IMPLEMENTATION.md`
- `docs/DATABASE_SECURITY.md`
- Application packages under `apps/frontend`, `apps/backend`, and `apps/worker`
- The Version 10 `.docx`. It was not in the workspace. The review used the supplied Version 10 PDF.

### Architectural decisions

- One Compose service, `postgres`, on a private bridge network named `cleaning_platform_net`.
- Named volume `cleaning_platform_postgres_data`. `pnpm db:down` does not delete it.
- Database name `cleaning_platform`.
- Container port 5432. Host port comes from `POSTGRES_HOST_PORT` and is bound to `127.0.0.1` only.
- This machine already has a PostgreSQL process listening on 5432, so the local `.env` uses host port 5433.
- No password is written into the Dockerfile, Compose file, or any Git-tracked file.
- The Dockerfile installs no extra packages. The official image already provides the server, `psql`, `pg_isready`, and first-boot init scripts.
- New data directories are initialized with data checksums, UTF-8, and locale `C.UTF-8`. Those arguments apply only when the volume is empty.
- `POSTGRES_USER` is the Docker bootstrap superuser. The official image requires that login to create the cluster. It is not a business role and it is not the future API or worker login. Azure will not give the application an unrestricted superuser.
- No init SQL was added. Scripts in `infrastructure/postgres/init` run only on an empty data directory, so they are not the mechanism for later role provisioning.
- Host processes connect through `localhost` and `POSTGRES_HOST_PORT`. Containers on the Compose network connect through the hostname `postgres` and port 5432.
- Azurite, the Service Bus emulator, and its SQL Server dependency are described in Version 10 section 27 for a later full local stack. They are not part of Stage 1.

### Commands executed

From the repository root in PowerShell:

```powershell
nvm install 26.13.1
nvm use 26.13.1
npm install -g pnpm@12.23.0 --allow-scripts=pnpm
nvm reshim
pnpm install
docker compose config --quiet
pnpm db:up
pnpm db:check
```

Persistence was then checked with a temporary table, a container restart, a read, and a drop. That table is not part of the schema.

### Actual test results

| Check | Result |
| --- | --- |
| Compose configuration | Valid (`docker compose config --quiet`, exit 0) |
| Image build | Succeeded. Image `cleaning-platform-postgres:17.12` |
| Container start | `cleaning-platform-postgres` started |
| Health check | `healthy` before and after restart |
| Published port | `127.0.0.1:5433 -> 5432/tcp` |
| Database exists | In-container and host connections both returned database `cleaning_platform` |
| Connections accepted | `pg_isready` reported accepting connections. Host connection through `host.docker.internal` and port 5433 succeeded as `cleaning_platform_admin` |
| Server settings | Version 17.12, data checksums on, encoding UTF8, `password_encryption` `scram-sha-256` |
| Persistence | Inserted `stage1-restart-check`, restarted the container, read the same value back, then dropped the probe table |
| Application tables | `0` ordinary tables in schema `public` after the probe was removed |
| Credentials in Git | `.env` matches `.gitignore`. A content scan found the password only in `.env`. `git status` does not list `.env` |
| pnpm install | Succeeded with TypeScript 7.0.2 |

`pnpm db:check` exit code was 0.

### Errors and unresolved issues

No Stage 1 verification failed.

These items are recorded for later stages. Version 10 overrides earlier sections where it says so. Items still open are marked unresolved.

Resolved by a later Version 10 section, not by a new design choice:

- Tenant context names in the build brief (`app.current_business_id`) differ from section 27.4 (`app.business_id`, `app.user_id`, `app.role`). Stage 5 will use the section 27.4 names.
- Sections 12 and 13 still list QR replacement statuses `IN_PROGRESS`, `PENDING_CONFIRMATION`, and `COMPLETED`. Sections 6.2 and 26 limit the statuses to `PENDING`, `CONFIRMED`, and `CANCELLED`, and use `confirmedByUserId` / `confirmedAt`.
- Section 3.3 shows role profiles as one-to-one with `User`. Section 27.6 requires profile rows to use composite key `(businessId, userId)` so one account can belong to more than one business.
- Section 13 says only a Business Owner creates Supervisor and Receptionist accounts, then says a Receptionist may invite Supervisors and Cleaners. Sections 3.4 and 16.1 agree that a Receptionist may invite Supervisor and Cleaner, a Supervisor may invite Cleaner, and a Business Owner cannot invite another Business Owner.
- Section 13 still describes a supervisor on `SiteAssignment`. Section 26 removes `supervisorUserId`. The supervisor is `Site.supervisorId`.
- Section 12 gives Notification the statuses `QUEUED`, `SENT`, and `FAILED`. Section 18 is the canonical notification schema: read state is `Notification.readAt`, and delivery status lives on `NotificationDelivery`.
- Section 12 mentions `User.invitedAt`. Section 16 stores invitations in `Invitation`, not on `User`.

Unresolved before schema design:

- Section 27.6 says the rules for several physical site QR copies that share one QR identity still need confirmation. `tokenHash` is described as unique per identity, while multiple `QRLabel` rows may represent physical copies.
- Section 27.6 says Subscription billing, Stripe webhook mapping, plan pricing, and the status state machine are not finalized. `Subscription.status` is an open `VARCHAR(40)`.
- `BusinessOwnerProfile.businessAccessLevel` is only an example (`FULL_ADMIN`). It is not a closed list. The 10 November review recommended removing it so it does not become a second permission axis. Version 10 did not remove it.
- Some address and contact columns omit a length in the dictionary tables. Lengths will be taken from the explicit sibling fields unless you specify otherwise. Examples: Business `suburb`, `state`, `postcode`, and `country`.

The 10 November architecture review recommended additional entities such as `AccountToken`, `AttendanceCorrection`, `WorkflowStatusEvent`, `SupplyRequestAmendment`, `QRLabelSlot`, `SiteSupervisorAssignment`, and `BusinessSettings`. Version 10 did not adopt those tables. They will not be added unless you approve them.

`cleaning_platform_admin` is currently a superuser with `CREATEDB`, `CREATEROLE`, and `BYPASSRLS`. That is expected for the official image's bootstrap login. Stage 2 has to add separate non-superuser runtime roles before any application connection is allowed to use the database.

### Security considerations

- The host port is bound to loopback only.
- The database password exists only in the untracked `.env`.
- `.env.example` contains the placeholder `replace-with-a-long-random-password`.
- No application role, Row-Level Security policy, or API exists yet. The bootstrap login must not be copied into application configuration.
- `pnpm db:down` keeps the volume. Removing it requires an explicit `docker compose down -v`, which was not run.

### Manual verification

From the repository root:

```powershell
pnpm db:ps
pnpm db:check
docker compose exec postgres psql -U cleaning_platform_admin -d cleaning_platform -c "SELECT current_database();"
```

The container should be healthy, and both checks should report database `cleaning_platform`.

### Proposed next stage

Stage 2 was approved after this record and is documented below.

## Stage 2 — PostgreSQL roles and privileges

Status: implemented and verified locally on 29 November 2026. Not committed. Not pushed.

No application tables or Prisma schema were created.

### Completed work

- Added repeatable role provisioning that can be run against an existing data volume. It is not a Docker first-boot script.
- Separated the Docker bootstrap administrator from the schema owner, migration login, API login, worker login, public-report login, and read-only reporting login.
- Revoked `PUBLIC` connect, schema usage, and schema create privileges.
- Set default privileges so objects created by `app_owner` grant data access to the API and worker, select access to reporting, and no table access to the public-report login.
- Locked `AuditEvent` to insert and select for the API and worker when that table exists.
- Tested each login over a password-authenticated Docker network connection.

### Files created or modified

- `infrastructure/postgres/scripts/provision-roles.sql`
- `infrastructure/postgres/scripts/provision-roles.ps1`
- `infrastructure/postgres/scripts/test-roles.ps1`
- `infrastructure/postgres/init/README.md`
- `docs/DATABASE_SECURITY.md`
- `docs/DEVELOPMENT_PROGRESS.md`
- `.env.example`
- `.env` (local passwords only; still ignored by Git)
- `package.json`
- `README.md`

### Architectural decisions

- Role names `app_api` and `app_worker` match the Version 10 policy example. `app_owner`, `app_migrator`, `app_public_report`, and `app_reporting` follow the same prefix.
- `app_migrator` has `SET ROLE app_owner` on login, so migration-created tables belong to the non-login owner.
- The local bootstrap user stays a superuser because the official PostgreSQL image requires that to initialize the cluster. The provisioning script also runs for a non-superuser administrator with `CREATEROLE`, which is the Azure case.
- The administrator running the script is granted membership in `app_owner` so default privileges can be set without superuser.
- Schema `public` stays owned by `pg_database_owner`. Transferring ownership of the schema itself could lock out an Azure administrator who is not a superuser.
- `AuditEvent` update and delete are revoked by the provisioning script when the table exists. The future migration that creates it must run that script, or the same revoke, before the migration commits.
- Container-local sockets remain `trust`, which is the official image default. Connections from outside the container, including Windows through port 5433, use `scram-sha-256`.

### Commands executed

```powershell
pnpm db:test-roles
pnpm db:check
```

`pnpm db:test-roles` runs provisioning twice.

### Actual test results

`pnpm db:test-roles` exited 0. Every check printed `PASS`, including:

- All six application roles have the expected superuser, createdb, createrole, login, bypassrls, and inherit flags.
- `PUBLIC` has no database or schema privileges.
- Only `app_owner` can create objects in `public`.
- Each login succeeds with its password and fails with a wrong password.
- `app_migrator` session user stays `app_migrator` and current user becomes `app_owner`.
- A table created through `app_migrator` is owned by `app_owner`.
- `app_api` can insert, update, and select that table, and cannot create a table, database, or become `app_owner`.
- `app_worker` can insert and cannot create a table.
- `app_reporting` can select and cannot insert.
- `app_public_report` cannot read the table.

A later adjustment grants `app_public_report` `INSERT` only on `PublicReport` when that table exists. `TEMP` stays with the migration, API, worker, and reporting logins. `app_reporting` stays select-only. `pnpm db:test-roles` was run again after that grant and passed.
- `app_api` can insert into `AuditEvent` and cannot update or delete it.
- `app_migrator` cannot create roles.
- The second provisioning run succeeds.
- Probe tables are removed. Public schema table count is 0.

`pnpm db:check` exited 0 after the grants. The server was healthy and the bootstrap login could still connect.

A scan of repository files found none of the `.env` passwords.

### Errors or unresolved issues

No Stage 2 test failed.

The open schema questions from Stage 1 are unchanged. They belong to the Prisma schema stage, not to these logins.

`cleaning_platform_admin` is still a local superuser. That is intentional for the Docker image and is not an application login.

### Security considerations

- Runtime logins cannot bypass Row-Level Security, create roles, or create databases. Policies are not enabled yet, so this is the role attribute only.
- Passwords were generated locally and were not written to Git-tracked files.
- Business users still have no PostgreSQL accounts.
- Default table privileges include update and delete. `AuditEvent` is explicitly reduced to select and insert.

### Manual verification

```powershell
pnpm db:ps
docker compose exec postgres psql -U cleaning_platform_admin -d cleaning_platform -c "\du"
```

`\du` should list `app_owner` as no login, and `app_migrator`, `app_api`, `app_worker`, `app_public_report`, and `app_reporting` as logins without superuser.

```powershell
docker compose exec postgres psql -U app_api -d cleaning_platform -c "\dt"
```

`\dt` should report that there are no relations. From Windows, `psql -h localhost -p 5433 -U app_api -d cleaning_platform` asks for `POSTGRES_API_PASSWORD` from `.env`.

### Proposed next stage

Stage 3: Prisma schema and enumerations for the approved Release 1 entities, then generate the Prisma Client without applying an unreviewed schema.

This stage was approved after the role work and is recorded below.

## Stage 3 — Prisma schema and generated client

Status: implemented and validated locally on 29 November 2026. The schema has not been applied to PostgreSQL. Not committed. Not pushed.

### Completed work

- Added `@cleaning-platform/database` with Prisma ORM 7.10.1, `@prisma/adapter-pg` 7.10.1, and `pg` 8.23.1.
- Wrote the Release 1 schema and enumerations in `packages/database/prisma/schema.prisma`.
- Pointed the Prisma CLI at `DIRECT_DATABASE_URL` through `app_migrator`.
- Generated the client into `packages/database/src/generated`.
- Added `getPrismaClient()`, which reads `DATABASE_URL` and keeps one client per process.
- Recorded the field mapping and the items deferred to Stage 4 in `docs/DATABASE_IMPLEMENTATION.md`.

### Verification

`pnpm db:validate` reported the schema valid. `pnpm db:generate` wrote Prisma Client 7.10.1. `pnpm --filter @cleaning-platform/database build` typechecked the package. The public schema still has no application tables.

Prisma 7.10.1 prints a Node.js support notice on Node.js 26.13.1. Validation, generation, and the TypeScript build still completed.

pnpm 12 blocks dependency install scripts until they are listed under `allowBuilds` in `pnpm-workspace.yaml`. `prisma` and `@prisma/engines` are allowed there.

### Not started

Migrations, check constraints, partial unique indexes, immutability triggers, Row-Level Security, `withTenant()`, seed data, and application packages.

### Proposed next stage

Stage 4: SQL migrations that create the approved tables, then the constraints and indexes Prisma cannot express. Apply them with `app_migrator`. Do not use `prisma db push` or `prisma migrate reset`.

The business-table migration must include `packages/database/prisma/rls/business-policies.sql`, `protect-audit-event.sql`, and `submit-public-report.sql` before it commits. The helpers for that migration are recorded below. The business tables are not created yet.

## Row-Level Security infrastructure

Status: helpers installed on the local database on 30 November 2026. Business tables are still not created. Not committed. Not pushed.

### Completed work

- Role tests now use `cleaning_platform_role_test` and drop that database. They no longer create or drop `AuditEvent` or `PublicReport` in `cleaning_platform`.
- Provisioning uses `current_database()`, repairs grants on objects that already exist, revokes `TRUNCATE`, keeps `PUBLIC` from executing `app_owner` functions, and rejects runtime membership in privileged roles.
- `AuditEvent` protection, including `TRUNCATE`, is in `packages/database/prisma/rls/protect-audit-event.sql` and in the provisioning script.
- Prisma migration `20261130100000_rls_infrastructure` installs `current_business_id()` and the policy helpers. It was applied locally with `app_migrator`.
- `withBusinessContext()` sets transaction-local `app.business_id` through a bound parameter.
- `pnpm db:test-rls` proves isolation on disposable fixture tables, then drops `cleaning_platform_rls_test`.

### Verification

`pnpm db:test-roles` passed. `pnpm db:test-rls` passed, including the Prisma pooled-connection check. After `pnpm db:migrate` and another provision, the operational public schema contains `_prisma_migrations` only. The four RLS functions are owned by `app_owner`. `app_api` can execute `current_business_id()` and cannot read `_prisma_migrations` or execute `apply_direct_business_rls`. `PUBLIC` and `app_public_report` cannot execute `current_business_id()`.

Azure Flexible Server was not used. The Docker bootstrap login is still a local superuser and bypasses RLS. `app_owner` does not.

### Proposed next stage

Create the Release 1 tables in a Prisma migration and append the RLS catalog in that same migration. Do not use `prisma db push` or `prisma migrate reset`.
