# Database implementation mapping

Stage 3 maps Version 10 Release 1 entities into `packages/database/prisma/schema.prisma` and generates the Prisma Client. This file is the mapping. The business tables are not created by the current migration. Row-Level Security for those tables is specified in `docs/DATABASE_RLS.md`.

Every foreign key uses `onDelete: Restrict` and `onUpdate: NoAction`. UUID primary keys use `@default(uuid())` and `@db.Uuid`. Prisma emits `gen_random_uuid()` for those defaults. Timestamps use `@db.Timestamptz(6)`. Dates use `@db.Date`. Clock times use `@db.Time(0)`. JSON uses `@db.JsonB`. Money-like quantities use `@db.Decimal(10, 2)`.

`createdAt` defaults to `now()`. `updatedAt` uses `@updatedAt` where the common rule requires it. `AuditEvent` has `occurredAt` and no `updatedAt`. `ProcessedEvent` has `processedAt` only. `MessageRead` has `seenAt` only.

## Type mapping

| Dictionary type | PostgreSQL | Prisma |
| --- | --- | --- |
| UUID | `uuid` | `String @db.Uuid` |
| timestamp with time zone | `timestamptz(6)` | `DateTime @db.Timestamptz(6)` |
| date | `date` | `DateTime @db.Date` |
| time | `time(0)` | `DateTime @db.Time(0)` |
| short text | `varchar(n)` | `String @db.VarChar(n)` |
| long text | `text` | `String @db.Text` |
| closed set | PostgreSQL enum | Prisma enum |
| JSON object | `jsonb` | `Json @db.JsonB` |
| decimal quantity | `numeric(10,2)` | `Decimal @db.Decimal(10, 2)` |
| integer | `integer` | `Int` |
| large file size | `bigint` | `BigInt` |
| boolean | `boolean` | `Boolean` |

A required Prisma field is `NOT NULL`. A field written `Type?` is nullable. Defaults are the Prisma `@default` values in the schema.

## Decisions already settled

- Row-Level Security session values will be `app.business_id`, `app.user_id`, and `app.role`. Policies are Stage 5.
- QR replacement status is `PENDING`, `CONFIRMED`, or `CANCELLED`. Confirmation is `confirmedByUserId` and `confirmedAt`.
- Receptionists may access existing site QR codes for authorized operational purposes but must not initiate, confirm, cancel or otherwise perform site QR code replacement operations.
- Role profiles use the composite primary key `(businessId, userId)`.
- A receptionist may invite a supervisor or a cleaner. `InvitationRole` is `SUPERVISOR`, `RECEPTIONIST`, or `CLEANER`.
- The site supervisor is `Site.supervisorId`.
- Delivery state lives on `NotificationDelivery`.
- Invitations are `Invitation` rows. `User` has no `invitedAt`.
- `User.email` is unique. Stage 4 adds a unique index on `lower(email)`.
- `(businessId, assetTag)` and `(businessId, itemCode)` are unique. PostgreSQL unique constraints allow multiple nulls, which matches “unique when the value is supplied.”
- `QRLabel.tokenHash` is indexed and is not unique. `EquipmentQRLabel.tokenHash` is unique.
- `Subscription.status` and `BusinessOwnerProfile.businessAccessLevel` are `varchar(40)`. `supervisorStatus` and `employmentStatus` are required `varchar(40)` strings because Version 10 did not list allowed values.
- Address fields that Version 10 left without a length use `varchar(100)` for suburb, state, and country, and `varchar(20)` for postcode. Site contact email is `varchar(254)`. Site phone is `varchar(30)`. `ownerTitle` is `varchar(160)`.

## Left for Stage 4

Prisma can express the tables, enums, ordinary unique constraints, and foreign keys. These rules need SQL in the migration:

- One open attendance row per cleaner.
- Unique index on `lower(User.email)`.
- At most one active inspection template per site.
- At most one conversation initiator.
- `AuditEvent` immutability. The Stage 2 grant script already removes update and delete from `app_api` and `app_worker` once the table exists. The migration must re-run that lock.
- Tenant consistency for `EquipmentFault` against its equipment and site.
- Composite foreign key from `QRReplacement.newQRLabelId` to the same site.
- Composite foreign key from `PublicReport.qrLabelId` to the same site.
- Check constraints that Version 10 states in prose, such as non-negative quantities and end dates on or after start dates.

`Equipment.businessId` is both the business foreign key and part of the composite foreign key to `Site (id, businessId)`. The same pattern is used for supply requests and public reports. Inspections use composite foreign keys so the template and the QR label belong to the inspection’s site. Messages require the sender to be a participant in that conversation.

No archive tables were added. Review-only entities such as `AccountToken`, `AttendanceCorrection`, `WorkflowStatusEvent`, `SupplyRequestAmendment`, `QRLabelSlot`, `SiteSupervisorAssignment`, `BusinessSettings`, and `MessageUser` were not added.

## Open product questions

These are encoded as the assumptions above. They do not block the schema.

- Whether several physical site QR copies share one `tokenHash`.
- The subscription status state machine. `status` stays a string until that list is approved.
- The closed set for `businessAccessLevel`.

## Entity catalog

Tenant means the column Stage 5 will use for `app.business_id`. “Through parent” means the row has no `businessId` of its own and inherits the tenant from the named parent. Cardinality is the relationship from this entity to that parent.

| Entity | Primary key | Tenant | Deletion rule |
| --- | --- | --- | --- |
| `User` | `id` | platform account | Restrict. Email unique. Optional self-reference `createdByUserId`. |
| `UserRole` | `id` | `businessId` | Many roles per user and business. Unique `(userId, businessId, role)`. |
| `BusinessOwnerProfile` | `(businessId, userId)` | `businessId` | One profile per user per business. |
| `SupervisorProfile` | `(businessId, userId)` | `businessId` | One profile per user per business. |
| `ReceptionistProfile` | `(businessId, userId)` | `businessId` | One profile per user per business. |
| `CleanerProfile` | `(businessId, userId)` | `businessId` | One profile per user per business. |
| `Business` | `id` | the tenant root | Optional unique `logoFileId` to `Attachment`. Optional one `Subscription`. |
| `Site` | `id` | `businessId` | Unique `(businessId, siteCode)`. Unique `(id, businessId)` supports child composite keys. Optional `supervisorId`. |
| `ShiftSchedule` | `id` | through `Site` | Many schedules per site. Unique `(id, siteId)`. |
| `SiteAssignment` | `id` | through `ShiftSchedule` | Unique `(shiftScheduleId, cleanerUserId, startDate)`. |
| `Attendance` | `id` | `siteId`, also through assignment | Many attendances. Open-attendance uniqueness is Stage 4. |
| `QRLabel` | `id` | `siteId` | Many labels per site. Unique `(id, siteId)`. `tokenHash` indexed, not unique. |
| `QRReplacement` | `id` | `siteId` | Old label composite foreign key includes `siteId`. New label is a simple optional foreign key until Stage 4. |
| `Equipment` | `id` | `businessId` | Composite foreign key `(siteId, businessId)` to `Site`. Unique `(businessId, assetTag)`. |
| `EquipmentFault` | `id` | through equipment and `siteId` | Simple foreign keys. Cross-tenant check is Stage 4. |
| `EquipmentQRLabel` | `id` | through `Equipment` | One label per equipment. `tokenHash` unique. |
| `SupplyItem` | `id` | `businessId` | Unique `(businessId, itemCode)`. |
| `SupplyRequest` | `id` | `businessId` | Composite foreign key `(siteId, businessId)` to `Site`. |
| `SupplyRequestLine` | `id` | through `SupplyRequest` | Unique `(supplyRequestId, supplyItemId)`. |
| `InspectionTemplate` | `id` | `siteId` | Unique `(siteId, versionNumber)` and `(id, siteId)`. One-active rule is Stage 4. |
| `InspectionTemplateItem` | `id` | through template | Unique `(templateId, sortOrder)` and `(id, templateId)`. |
| `Inspection` | `id` | `siteId` | Composite foreign keys to the template and QR label on that site. `qrLabelId` required. |
| `InspectionItemResult` | `id` | through `Inspection` | Unique `(inspectionId, templateItemId)`. |
| `InspectionResponse` | `id` | through item result | Many responses per result. |
| `PublicReport` | `id` | `businessId` | Composite site foreign key. Optional QR label foreign key is simple until Stage 4. |
| `Attachment` | `id` | `businessId` | Polymorphic `entityType` and `entityId`, with no foreign key. `storageKey` unique. |
| `AuditEvent` | `id` | `businessId` | Append-only. Optional actor. JSON before and after images. |
| `AuthSession` | `id` | through `User` | One session row per user (`userId` unique). |
| `Invitation` | `id` | `businessId` | `tokenHash` unique. |
| `Conversation` | `id` | `businessId` | Unique `(businessId, participantSetKey)`. |
| `ConversationParticipant` | `id` | through `Conversation` | Unique `(conversationId, userId)`. One-initiator rule is Stage 4. |
| `Message` | `id` | through `Conversation` | Sender must be a participant: composite foreign key `(conversationId, senderUserId)`. |
| `MessageRead` | `id` | through `Message` | Unique `(messageId, userId)`. |
| `NotificationType` | `id` | global catalog | `code` unique. No `businessId`. |
| `Notification` | `id` | `businessId` | Many per recipient. Optional JSON payload. |
| `NotificationPreference` | `id` | `businessId` | Unique `(userId, businessId, notificationTypeId)`. |
| `PushSubscription` | `id` | through `User` | `endpoint` unique. No `businessId`. |
| `NotificationDelivery` | `id` | through `Notification` | One row per delivery attempt channel. |
| `OutboxEvent` | `id` | optional `businessId` | `deduplicationKey` unique. |
| `ProcessedEvent` | `id` | none | Unique `(eventId, handlerName)`. `eventId` is not a foreign key. |
| `Subscription` | `id` | `businessId` unique | One row per business. Plan is an enum. Status is a string. Stripe ids are optional and unique. |

## Runtime client

`getPrismaClient(role)` in `packages/database/src/client.ts` creates one `PrismaClient` per runtime login. The API pool, the worker pool, the public-report pool, and the reporting pool are not interchangeable. `DATABASE_POOL_MAX` defaults to 5 for each pool. The API process opens `app_api` and `app_public_report`. The worker opens `app_worker`. A reporting process opens `app_reporting` and does not run in the other processes.

`probeDatabase(role)` checks that pool with `SELECT 1`. The health routes use it. The probe does not read a tenant table and does not set `app.business_id`.

`withBusinessContext()` sets transaction-local `app.business_id` and runs the query on that transaction. The caller passes a business id only after membership or a trusted job has been verified.

`prisma.config.ts` reads `DIRECT_DATABASE_URL` for Prisma CLI commands. That URL uses `app_migrator`. Generating the client does not connect as the bootstrap administrator and does not create tables.
