-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED', 'DISABLED');

-- CreateEnum
CREATE TYPE "BusinessRole" AS ENUM ('BUSINESS_OWNER', 'SUPERVISOR', 'RECEPTIONIST', 'CLEANER');

-- CreateEnum
CREATE TYPE "InvitationRole" AS ENUM ('SUPERVISOR', 'RECEPTIONIST', 'CLEANER');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "BusinessStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "SiteStatus" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ENDED');

-- CreateEnum
CREATE TYPE "ScheduleStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('CHECKED_IN', 'CHECKED_OUT');

-- CreateEnum
CREATE TYPE "QrLabelStatus" AS ENUM ('PENDING', 'ACTIVE', 'RETIRED', 'DAMAGED');

-- CreateEnum
CREATE TYPE "QrReplacementStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EquipmentCondition" AS ENUM ('GOOD', 'NEEDS_ATTENTION', 'OUT_OF_SERVICE', 'RETIRED');

-- CreateEnum
CREATE TYPE "FaultSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "FaultStatus" AS ENUM ('PENDING', 'DONE');

-- CreateEnum
CREATE TYPE "SupplyRequestStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'DECLINED');

-- CreateEnum
CREATE TYPE "InspectionStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'RESPONSE_PENDING', 'COMPLETED');

-- CreateEnum
CREATE TYPE "InspectionOutcome" AS ENUM ('PASS', 'NEEDS_ATTENTION', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "InspectionItemStatus" AS ENUM ('OPEN', 'RESPONSE_SUBMITTED', 'APPROVED', 'FURTHER_ATTENTION');

-- CreateEnum
CREATE TYPE "InspectionDecision" AS ENUM ('APPROVED', 'FURTHER_ATTENTION');

-- CreateEnum
CREATE TYPE "PublicReportType" AS ENUM ('CLEANING_ATTENTION', 'CLEANING_RELATED_HAZARD');

-- CreateEnum
CREATE TYPE "PublicReportStatus" AS ENUM ('RECEIVED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED_INVALID');

-- CreateEnum
CREATE TYPE "AttachmentStatus" AS ENUM ('PENDING_UPLOAD', 'PROCESSING', 'AVAILABLE', 'FAILED', 'DELETED');

-- CreateEnum
CREATE TYPE "NotificationClassification" AS ENUM ('OPTIONAL', 'REQUIRED');

-- CreateEnum
CREATE TYPE "DeliveryChannel" AS ENUM ('IN_APP', 'PUSH', 'EMAIL');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'ACCEPTED', 'FAILED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PUBLISHING', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('BASIC', 'BUSINESS', 'PROFESSIONAL');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" VARCHAR(255),
    "phone" VARCHAR(30),
    "accountStatus" "AccountStatus" NOT NULL DEFAULT 'INVITED',
    "emailVerifiedAt" TIMESTAMPTZ(6),
    "lastLoginAt" TIMESTAMPTZ(6),
    "createdByUserId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "disabledAt" TIMESTAMPTZ(6),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "role" "BusinessRole" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessOwnerProfile" (
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "ownerTitle" VARCHAR(160),
    "isPrimaryOwner" BOOLEAN NOT NULL,
    "businessAccessLevel" VARCHAR(40),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "BusinessOwnerProfile_pkey" PRIMARY KEY ("businessId","userId")
);

-- CreateTable
CREATE TABLE "SupervisorProfile" (
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "employeeNumber" VARCHAR(60),
    "jobTitle" VARCHAR(160),
    "supervisorStatus" VARCHAR(40) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SupervisorProfile_pkey" PRIMARY KEY ("businessId","userId")
);

-- CreateTable
CREATE TABLE "ReceptionistProfile" (
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "employeeNumber" VARCHAR(60),
    "receptionLocation" VARCHAR(160),
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ReceptionistProfile_pkey" PRIMARY KEY ("businessId","userId")
);

-- CreateTable
CREATE TABLE "CleanerProfile" (
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "employeeNumber" VARCHAR(60),
    "employmentStatus" VARCHAR(40) NOT NULL,
    "startDate" DATE,
    "endDate" DATE,
    "emergencyContactName" VARCHAR(160),
    "emergencyContactPhone" VARCHAR(30),
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CleanerProfile_pkey" PRIMARY KEY ("businessId","userId")
);

-- CreateTable
CREATE TABLE "Business" (
    "id" UUID NOT NULL,
    "legalName" VARCHAR(200) NOT NULL,
    "tradingName" VARCHAR(200),
    "businessEmail" VARCHAR(254) NOT NULL,
    "businessPhone" VARCHAR(30),
    "addressLine1" VARCHAR(200),
    "addressLine2" VARCHAR(200),
    "suburb" VARCHAR(100),
    "state" VARCHAR(100),
    "postcode" VARCHAR(20),
    "country" VARCHAR(100),
    "timezone" VARCHAR(64) NOT NULL,
    "logoFileId" UUID,
    "status" "BusinessStatus" NOT NULL,
    "assetTagPrefix" VARCHAR(20),
    "nextAssetTagNumber" INTEGER,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Site" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "siteCode" VARCHAR(40) NOT NULL,
    "siteName" VARCHAR(160) NOT NULL,
    "clientName" VARCHAR(160),
    "addressLine1" VARCHAR(200) NOT NULL,
    "addressLine2" VARCHAR(200),
    "suburb" VARCHAR(100) NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "postcode" VARCHAR(20) NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "siteContactName" VARCHAR(160),
    "siteContactEmail" VARCHAR(254),
    "phone" VARCHAR(30),
    "supervisorId" UUID,
    "timezone" VARCHAR(64) NOT NULL,
    "status" "SiteStatus" NOT NULL,
    "accessInstructions" TEXT,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Site_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftSchedule" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "shiftName" VARCHAR(100) NOT NULL,
    "dayOfWeek" "DayOfWeek",
    "plannedStartTime" TIME(0),
    "expectedDurationMinutes" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "recurrenceRule" VARCHAR(255),
    "status" "ScheduleStatus" NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ShiftSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteAssignment" (
    "id" UUID NOT NULL,
    "shiftScheduleId" UUID NOT NULL,
    "cleanerUserId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "assignmentStatus" "AssignmentStatus" NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SiteAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "cleanerUserId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "siteAssignmentId" UUID NOT NULL,
    "shiftScheduleId" UUID,
    "checkedInAt" TIMESTAMPTZ(6) NOT NULL,
    "expectedDurationMinutes" INTEGER NOT NULL,
    "expectedFinishAt" TIMESTAMPTZ(6) NOT NULL,
    "checkedOutAt" TIMESTAMPTZ(6),
    "recordedDurationMinutes" INTEGER,
    "attendanceStatus" "AttendanceStatus" NOT NULL DEFAULT 'CHECKED_IN',
    "reminderSentAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QRLabel" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "labelNumber" INTEGER NOT NULL,
    "locationDescription" VARCHAR(160) NOT NULL,
    "replacementId" UUID,
    "labelStatus" "QrLabelStatus" NOT NULL,
    "printedAt" TIMESTAMPTZ(6),
    "installedAt" TIMESTAMPTZ(6),
    "activatedAt" TIMESTAMPTZ(6),
    "retiredAt" TIMESTAMPTZ(6),
    "tokenHash" VARCHAR(255) NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "QRLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QRReplacement" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "oldQRLabelId" UUID NOT NULL,
    "newQRLabelId" UUID,
    "initiatedByUserId" UUID NOT NULL,
    "initiatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacementStatus" "QrReplacementStatus" NOT NULL,
    "confirmedByUserId" UUID,
    "confirmedAt" TIMESTAMPTZ(6),
    "replacementNote" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "QRReplacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "assetTag" VARCHAR(60),
    "equipmentName" VARCHAR(160) NOT NULL,
    "serialNumber" VARCHAR(120),
    "brand" VARCHAR(120),
    "model" VARCHAR(120),
    "purchaseDate" DATE,
    "lastServicedAt" TIMESTAMPTZ(6),
    "conditionStatus" "EquipmentCondition" NOT NULL,
    "notes" TEXT,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentFault" (
    "id" UUID NOT NULL,
    "equipmentId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "reportedByUserId" UUID NOT NULL,
    "faultTitle" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL,
    "severity" "FaultSeverity",
    "status" "FaultStatus" NOT NULL DEFAULT 'PENDING',
    "reportedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedByUserId" UUID,
    "completedAt" TIMESTAMPTZ(6),
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EquipmentFault_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentQRLabel" (
    "id" UUID NOT NULL,
    "equipmentId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "printedAt" TIMESTAMPTZ(6),
    "lastReprintedAt" TIMESTAMPTZ(6),
    "keyVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EquipmentQRLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplyItem" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "itemCode" VARCHAR(60),
    "itemName" VARCHAR(160) NOT NULL,
    "category" VARCHAR(80),
    "unitOfMeasure" VARCHAR(40) NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SupplyItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplyRequest" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "requestedByUserId" UUID NOT NULL,
    "status" "SupplyRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "approvedByUserId" UUID,
    "approvedAt" TIMESTAMPTZ(6),
    "decisionNotes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SupplyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplyRequestLine" (
    "id" UUID NOT NULL,
    "supplyRequestId" UUID NOT NULL,
    "supplyItemId" UUID NOT NULL,
    "requestedQuantity" DECIMAL(10,2) NOT NULL,
    "approvedQuantity" DECIMAL(10,2),
    "unitOfMeasureSnapshot" VARCHAR(40) NOT NULL,
    "amendedByUserId" UUID,
    "amendedAt" TIMESTAMPTZ(6),
    "lineNotes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SupplyRequestLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionTemplate" (
    "id" UUID NOT NULL,
    "templateName" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL,
    "siteId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InspectionTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionTemplateItem" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "itemLabel" VARCHAR(200) NOT NULL,
    "expectedStandard" TEXT,
    "sortOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InspectionTemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inspection" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "supervisorId" UUID NOT NULL,
    "qrLabelId" UUID NOT NULL,
    "scannedAt" TIMESTAMPTZ(6) NOT NULL,
    "startedAt" TIMESTAMPTZ(6),
    "submittedAt" TIMESTAMPTZ(6),
    "status" "InspectionStatus" NOT NULL,
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionItemResult" (
    "id" UUID NOT NULL,
    "inspectionId" UUID NOT NULL,
    "templateItemId" UUID NOT NULL,
    "outcome" "InspectionOutcome" NOT NULL,
    "issueNotes" TEXT,
    "responsibleCleanerId" UUID,
    "status" "InspectionItemStatus" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InspectionItemResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionResponse" (
    "id" UUID NOT NULL,
    "inspectionItemResultId" UUID NOT NULL,
    "cleanerUserId" UUID NOT NULL,
    "responseText" TEXT NOT NULL,
    "respondedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "decision" "InspectionDecision",
    "reviewNotes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InspectionResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicReport" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "qrLabelId" UUID,
    "reportType" "PublicReportType" NOT NULL,
    "description" TEXT NOT NULL,
    "locationDetail" VARCHAR(200),
    "reporterName" VARCHAR(160),
    "reporterEmail" VARCHAR(254),
    "reporterPhone" VARCHAR(30),
    "status" "PublicReportStatus" NOT NULL DEFAULT 'RECEIVED',
    "statusChangedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedCleanerId" UUID,
    "supervisorId" UUID,
    "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedByUserId" UUID,
    "resolvedAt" TIMESTAMPTZ(6),
    "resolutionNotes" TEXT,
    "dismissedByUserId" UUID,
    "dismissedAt" TIMESTAMPTZ(6),
    "dismissalReason" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PublicReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "entityType" VARCHAR(60) NOT NULL,
    "entityId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL,
    "fileSizeBytes" BIGINT,
    "thumbnailStorageKey" TEXT,
    "thumbnailMimeType" VARCHAR(120),
    "status" "AttachmentStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "uploadedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedAt" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "deletedByUserId" UUID,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "actorUserId" UUID,
    "entityType" VARCHAR(80) NOT NULL,
    "entityId" UUID NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "beforeData" JSONB,
    "afterData" JSONB,
    "reason" TEXT,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "lastUsedAt" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "invitedEmail" VARCHAR(254) NOT NULL,
    "invitedRole" "InvitationRole" NOT NULL,
    "invitedByUserId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "emailSentAt" TIMESTAMPTZ(6),
    "acceptedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "participantSetKey" VARCHAR(64) NOT NULL,
    "hasUnseenMessage" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "lastMessageAt" TIMESTAMPTZ(6),

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationParticipant" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "isInitiator" BOOLEAN NOT NULL,
    "historyHiddenAt" TIMESTAMPTZ(6),
    "joinedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ConversationParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderUserId" UUID NOT NULL,
    "messageText" TEXT,
    "seenAt" TIMESTAMPTZ(6),
    "deletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "editedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageRead" (
    "id" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "seenAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageRead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationType" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "classification" "NotificationClassification" NOT NULL,
    "titleTemplate" VARCHAR(255) NOT NULL,
    "messageTemplate" TEXT NOT NULL,
    "defaultInAppEnabled" BOOLEAN NOT NULL,
    "defaultPushEnabled" BOOLEAN NOT NULL,
    "defaultEmailEnabled" BOOLEAN NOT NULL,
    "isActive" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "NotificationType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "notificationTypeId" UUID NOT NULL,
    "recipientUserId" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "relatedEntityType" VARCHAR(80),
    "relatedEntityId" UUID,
    "payload" JSONB,
    "readAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "notificationTypeId" UUID NOT NULL,
    "inAppEnabled" BOOLEAN NOT NULL,
    "pushEnabled" BOOLEAN NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "deviceType" VARCHAR(50),
    "publicKey" TEXT,
    "authSecret" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "lastUsedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "pushSubscriptionId" UUID,
    "channel" "DeliveryChannel" NOT NULL,
    "deliveryStatus" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "sentAt" TIMESTAMPTZ(6),
    "lastError" TEXT,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" UUID NOT NULL,
    "businessId" UUID,
    "eventType" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(100) NOT NULL,
    "entityId" UUID NOT NULL,
    "payload" JSONB,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "deduplicationKey" VARCHAR(255) NOT NULL,
    "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedUntil" TIMESTAMPTZ(6),
    "claimedBy" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "lastError" TEXT,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessedEvent" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "handlerName" VARCHAR(100) NOT NULL,
    "processedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "stripeCustomerId" VARCHAR(255),
    "stripeSubscriptionId" VARCHAR(255),
    "currentPeriodEnd" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_createdByUserId_idx" ON "User"("createdByUserId");

-- CreateIndex
CREATE INDEX "UserRole_businessId_role_idx" ON "UserRole"("businessId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "UserRole_userId_businessId_role_key" ON "UserRole"("userId", "businessId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "Business_logoFileId_key" ON "Business"("logoFileId");

-- CreateIndex
CREATE INDEX "Business_status_idx" ON "Business"("status");

-- CreateIndex
CREATE INDEX "Site_supervisorId_idx" ON "Site"("supervisorId");

-- CreateIndex
CREATE INDEX "Site_createdByUserId_idx" ON "Site"("createdByUserId");

-- CreateIndex
CREATE INDEX "Site_status_idx" ON "Site"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Site_id_businessId_key" ON "Site"("id", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Site_businessId_siteCode_key" ON "Site"("businessId", "siteCode");

-- CreateIndex
CREATE INDEX "ShiftSchedule_siteId_status_idx" ON "ShiftSchedule"("siteId", "status");

-- CreateIndex
CREATE INDEX "ShiftSchedule_createdByUserId_idx" ON "ShiftSchedule"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftSchedule_id_siteId_key" ON "ShiftSchedule"("id", "siteId");

-- CreateIndex
CREATE INDEX "SiteAssignment_cleanerUserId_assignmentStatus_idx" ON "SiteAssignment"("cleanerUserId", "assignmentStatus");

-- CreateIndex
CREATE INDEX "SiteAssignment_createdByUserId_idx" ON "SiteAssignment"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteAssignment_shiftScheduleId_cleanerUserId_startDate_key" ON "SiteAssignment"("shiftScheduleId", "cleanerUserId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "SiteAssignment_id_shiftScheduleId_cleanerUserId_key" ON "SiteAssignment"("id", "shiftScheduleId", "cleanerUserId");

-- CreateIndex
CREATE INDEX "Attendance_cleanerUserId_attendanceStatus_idx" ON "Attendance"("cleanerUserId", "attendanceStatus");

-- CreateIndex
CREATE INDEX "Attendance_siteId_checkedInAt_idx" ON "Attendance"("siteId", "checkedInAt");

-- CreateIndex
CREATE INDEX "Attendance_siteAssignmentId_idx" ON "Attendance"("siteAssignmentId");

-- CreateIndex
CREATE INDEX "Attendance_shiftScheduleId_idx" ON "Attendance"("shiftScheduleId");

-- CreateIndex
CREATE INDEX "QRLabel_siteId_labelStatus_idx" ON "QRLabel"("siteId", "labelStatus");

-- CreateIndex
CREATE INDEX "QRLabel_replacementId_idx" ON "QRLabel"("replacementId");

-- CreateIndex
CREATE INDEX "QRLabel_tokenHash_idx" ON "QRLabel"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "QRLabel_id_siteId_key" ON "QRLabel"("id", "siteId");

-- CreateIndex
CREATE INDEX "QRReplacement_siteId_replacementStatus_idx" ON "QRReplacement"("siteId", "replacementStatus");

-- CreateIndex
CREATE INDEX "QRReplacement_oldQRLabelId_idx" ON "QRReplacement"("oldQRLabelId");

-- CreateIndex
CREATE INDEX "QRReplacement_newQRLabelId_idx" ON "QRReplacement"("newQRLabelId");

-- CreateIndex
CREATE INDEX "QRReplacement_initiatedByUserId_idx" ON "QRReplacement"("initiatedByUserId");

-- CreateIndex
CREATE INDEX "QRReplacement_confirmedByUserId_idx" ON "QRReplacement"("confirmedByUserId");

-- CreateIndex
CREATE INDEX "Equipment_siteId_idx" ON "Equipment"("siteId");

-- CreateIndex
CREATE INDEX "Equipment_createdByUserId_idx" ON "Equipment"("createdByUserId");

-- CreateIndex
CREATE INDEX "Equipment_conditionStatus_idx" ON "Equipment"("conditionStatus");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_businessId_assetTag_key" ON "Equipment"("businessId", "assetTag");

-- CreateIndex
CREATE INDEX "EquipmentFault_equipmentId_status_idx" ON "EquipmentFault"("equipmentId", "status");

-- CreateIndex
CREATE INDEX "EquipmentFault_siteId_status_idx" ON "EquipmentFault"("siteId", "status");

-- CreateIndex
CREATE INDEX "EquipmentFault_reportedByUserId_idx" ON "EquipmentFault"("reportedByUserId");

-- CreateIndex
CREATE INDEX "EquipmentFault_completedByUserId_idx" ON "EquipmentFault"("completedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentQRLabel_equipmentId_key" ON "EquipmentQRLabel"("equipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentQRLabel_tokenHash_key" ON "EquipmentQRLabel"("tokenHash");

-- CreateIndex
CREATE INDEX "SupplyItem_businessId_isActive_idx" ON "SupplyItem"("businessId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "SupplyItem_businessId_itemCode_key" ON "SupplyItem"("businessId", "itemCode");

-- CreateIndex
CREATE INDEX "SupplyRequest_businessId_status_submittedAt_idx" ON "SupplyRequest"("businessId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "SupplyRequest_siteId_idx" ON "SupplyRequest"("siteId");

-- CreateIndex
CREATE INDEX "SupplyRequest_requestedByUserId_idx" ON "SupplyRequest"("requestedByUserId");

-- CreateIndex
CREATE INDEX "SupplyRequest_reviewedByUserId_idx" ON "SupplyRequest"("reviewedByUserId");

-- CreateIndex
CREATE INDEX "SupplyRequest_approvedByUserId_idx" ON "SupplyRequest"("approvedByUserId");

-- CreateIndex
CREATE INDEX "SupplyRequestLine_supplyItemId_idx" ON "SupplyRequestLine"("supplyItemId");

-- CreateIndex
CREATE INDEX "SupplyRequestLine_amendedByUserId_idx" ON "SupplyRequestLine"("amendedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplyRequestLine_supplyRequestId_supplyItemId_key" ON "SupplyRequestLine"("supplyRequestId", "supplyItemId");

-- CreateIndex
CREATE INDEX "InspectionTemplate_siteId_isActive_idx" ON "InspectionTemplate"("siteId", "isActive");

-- CreateIndex
CREATE INDEX "InspectionTemplate_createdByUserId_idx" ON "InspectionTemplate"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionTemplate_id_siteId_key" ON "InspectionTemplate"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionTemplate_siteId_versionNumber_key" ON "InspectionTemplate"("siteId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionTemplateItem_templateId_sortOrder_key" ON "InspectionTemplateItem"("templateId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionTemplateItem_id_templateId_key" ON "InspectionTemplateItem"("id", "templateId");

-- CreateIndex
CREATE INDEX "Inspection_siteId_status_idx" ON "Inspection"("siteId", "status");

-- CreateIndex
CREATE INDEX "Inspection_supervisorId_idx" ON "Inspection"("supervisorId");

-- CreateIndex
CREATE INDEX "Inspection_qrLabelId_idx" ON "Inspection"("qrLabelId");

-- CreateIndex
CREATE INDEX "Inspection_templateId_idx" ON "Inspection"("templateId");

-- CreateIndex
CREATE INDEX "InspectionItemResult_templateItemId_idx" ON "InspectionItemResult"("templateItemId");

-- CreateIndex
CREATE INDEX "InspectionItemResult_responsibleCleanerId_idx" ON "InspectionItemResult"("responsibleCleanerId");

-- CreateIndex
CREATE INDEX "InspectionItemResult_status_idx" ON "InspectionItemResult"("status");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionItemResult_inspectionId_templateItemId_key" ON "InspectionItemResult"("inspectionId", "templateItemId");

-- CreateIndex
CREATE INDEX "InspectionResponse_inspectionItemResultId_respondedAt_idx" ON "InspectionResponse"("inspectionItemResultId", "respondedAt");

-- CreateIndex
CREATE INDEX "InspectionResponse_cleanerUserId_idx" ON "InspectionResponse"("cleanerUserId");

-- CreateIndex
CREATE INDEX "InspectionResponse_reviewedByUserId_idx" ON "InspectionResponse"("reviewedByUserId");

-- CreateIndex
CREATE INDEX "PublicReport_businessId_status_submittedAt_idx" ON "PublicReport"("businessId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "PublicReport_siteId_idx" ON "PublicReport"("siteId");

-- CreateIndex
CREATE INDEX "PublicReport_qrLabelId_idx" ON "PublicReport"("qrLabelId");

-- CreateIndex
CREATE INDEX "PublicReport_assignedCleanerId_idx" ON "PublicReport"("assignedCleanerId");

-- CreateIndex
CREATE INDEX "PublicReport_supervisorId_idx" ON "PublicReport"("supervisorId");

-- CreateIndex
CREATE INDEX "PublicReport_resolvedByUserId_idx" ON "PublicReport"("resolvedByUserId");

-- CreateIndex
CREATE INDEX "PublicReport_dismissedByUserId_idx" ON "PublicReport"("dismissedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_storageKey_key" ON "Attachment"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_thumbnailStorageKey_key" ON "Attachment"("thumbnailStorageKey");

-- CreateIndex
CREATE INDEX "Attachment_businessId_entityType_entityId_idx" ON "Attachment"("businessId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "Attachment_uploadedByUserId_idx" ON "Attachment"("uploadedByUserId");

-- CreateIndex
CREATE INDEX "Attachment_deletedByUserId_idx" ON "Attachment"("deletedByUserId");

-- CreateIndex
CREATE INDEX "Attachment_status_idx" ON "Attachment"("status");

-- CreateIndex
CREATE INDEX "AuditEvent_businessId_occurredAt_idx" ON "AuditEvent"("businessId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_businessId_entityType_entityId_occurredAt_idx" ON "AuditEvent"("businessId", "entityType", "entityId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_actorUserId_idx" ON "AuditEvent"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_userId_key" ON "AuthSession"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_businessId_invitedEmail_invitedRole_status_idx" ON "Invitation"("businessId", "invitedEmail", "invitedRole", "status");

-- CreateIndex
CREATE INDEX "Invitation_invitedByUserId_idx" ON "Invitation"("invitedByUserId");

-- CreateIndex
CREATE INDEX "Invitation_expiresAt_idx" ON "Invitation"("expiresAt");

-- CreateIndex
CREATE INDEX "Conversation_businessId_lastMessageAt_idx" ON "Conversation"("businessId", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_businessId_participantSetKey_key" ON "Conversation"("businessId", "participantSetKey");

-- CreateIndex
CREATE INDEX "ConversationParticipant_userId_idx" ON "ConversationParticipant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationParticipant_conversationId_userId_key" ON "ConversationParticipant"("conversationId", "userId");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_id_idx" ON "Message"("conversationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Message_senderUserId_idx" ON "Message"("senderUserId");

-- CreateIndex
CREATE INDEX "MessageRead_messageId_seenAt_idx" ON "MessageRead"("messageId", "seenAt");

-- CreateIndex
CREATE INDEX "MessageRead_userId_idx" ON "MessageRead"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageRead_messageId_userId_key" ON "MessageRead"("messageId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationType_code_key" ON "NotificationType"("code");

-- CreateIndex
CREATE INDEX "Notification_businessId_recipientUserId_readAt_createdAt_idx" ON "Notification"("businessId", "recipientUserId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_notificationTypeId_idx" ON "Notification"("notificationTypeId");

-- CreateIndex
CREATE INDEX "NotificationPreference_businessId_idx" ON "NotificationPreference"("businessId");

-- CreateIndex
CREATE INDEX "NotificationPreference_notificationTypeId_idx" ON "NotificationPreference"("notificationTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_userId_businessId_notificationTypeId_key" ON "NotificationPreference"("userId", "businessId", "notificationTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_revokedAt_idx" ON "PushSubscription"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_notificationId_channel_idx" ON "NotificationDelivery"("notificationId", "channel");

-- CreateIndex
CREATE INDEX "NotificationDelivery_pushSubscriptionId_idx" ON "NotificationDelivery"("pushSubscriptionId");

-- CreateIndex
CREATE INDEX "NotificationDelivery_deliveryStatus_createdAt_idx" ON "NotificationDelivery"("deliveryStatus", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_deduplicationKey_key" ON "OutboxEvent"("deduplicationKey");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_nextAttemptAt_createdAt_idx" ON "OutboxEvent"("status", "nextAttemptAt", "createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_businessId_idx" ON "OutboxEvent"("businessId");

-- CreateIndex
CREATE INDEX "OutboxEvent_entityType_entityId_idx" ON "OutboxEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "ProcessedEvent_processedAt_idx" ON "ProcessedEvent"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessedEvent_eventId_handlerName_key" ON "ProcessedEvent"("eventId", "handlerName");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_businessId_key" ON "Subscription"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_stripeCustomerId_key" ON "Subscription"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_stripeSubscriptionId_key" ON "Subscription"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_status_idx" ON "Subscription"("status");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "BusinessOwnerProfile" ADD CONSTRAINT "BusinessOwnerProfile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "BusinessOwnerProfile" ADD CONSTRAINT "BusinessOwnerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupervisorProfile" ADD CONSTRAINT "SupervisorProfile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupervisorProfile" ADD CONSTRAINT "SupervisorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ReceptionistProfile" ADD CONSTRAINT "ReceptionistProfile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ReceptionistProfile" ADD CONSTRAINT "ReceptionistProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "CleanerProfile" ADD CONSTRAINT "CleanerProfile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "CleanerProfile" ADD CONSTRAINT "CleanerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Business" ADD CONSTRAINT "Business_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "Attachment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ShiftSchedule" ADD CONSTRAINT "ShiftSchedule_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ShiftSchedule" ADD CONSTRAINT "ShiftSchedule_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SiteAssignment" ADD CONSTRAINT "SiteAssignment_shiftScheduleId_fkey" FOREIGN KEY ("shiftScheduleId") REFERENCES "ShiftSchedule"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SiteAssignment" ADD CONSTRAINT "SiteAssignment_cleanerUserId_fkey" FOREIGN KEY ("cleanerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SiteAssignment" ADD CONSTRAINT "SiteAssignment_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_cleanerUserId_fkey" FOREIGN KEY ("cleanerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_siteAssignmentId_fkey" FOREIGN KEY ("siteAssignmentId") REFERENCES "SiteAssignment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_shiftScheduleId_fkey" FOREIGN KEY ("shiftScheduleId") REFERENCES "ShiftSchedule"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRLabel" ADD CONSTRAINT "QRLabel_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRLabel" ADD CONSTRAINT "QRLabel_replacementId_fkey" FOREIGN KEY ("replacementId") REFERENCES "QRReplacement"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRReplacement" ADD CONSTRAINT "QRReplacement_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRReplacement" ADD CONSTRAINT "QRReplacement_oldQRLabelId_siteId_fkey" FOREIGN KEY ("oldQRLabelId", "siteId") REFERENCES "QRLabel"("id", "siteId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRReplacement" ADD CONSTRAINT "QRReplacement_newQRLabelId_fkey" FOREIGN KEY ("newQRLabelId") REFERENCES "QRLabel"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRReplacement" ADD CONSTRAINT "QRReplacement_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "QRReplacement" ADD CONSTRAINT "QRReplacement_confirmedByUserId_fkey" FOREIGN KEY ("confirmedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_siteId_businessId_fkey" FOREIGN KEY ("siteId", "businessId") REFERENCES "Site"("id", "businessId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_reportedByUserId_fkey" FOREIGN KEY ("reportedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_completedByUserId_fkey" FOREIGN KEY ("completedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "EquipmentQRLabel" ADD CONSTRAINT "EquipmentQRLabel_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyItem" ADD CONSTRAINT "SupplyItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_siteId_businessId_fkey" FOREIGN KEY ("siteId", "businessId") REFERENCES "Site"("id", "businessId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequest" ADD CONSTRAINT "SupplyRequest_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequestLine" ADD CONSTRAINT "SupplyRequestLine_supplyRequestId_fkey" FOREIGN KEY ("supplyRequestId") REFERENCES "SupplyRequest"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequestLine" ADD CONSTRAINT "SupplyRequestLine_supplyItemId_fkey" FOREIGN KEY ("supplyItemId") REFERENCES "SupplyItem"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SupplyRequestLine" ADD CONSTRAINT "SupplyRequestLine_amendedByUserId_fkey" FOREIGN KEY ("amendedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionTemplate" ADD CONSTRAINT "InspectionTemplate_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionTemplate" ADD CONSTRAINT "InspectionTemplate_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionTemplateItem" ADD CONSTRAINT "InspectionTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "InspectionTemplate"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_templateId_siteId_fkey" FOREIGN KEY ("templateId", "siteId") REFERENCES "InspectionTemplate"("id", "siteId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_qrLabelId_siteId_fkey" FOREIGN KEY ("qrLabelId", "siteId") REFERENCES "QRLabel"("id", "siteId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionItemResult" ADD CONSTRAINT "InspectionItemResult_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionItemResult" ADD CONSTRAINT "InspectionItemResult_templateItemId_fkey" FOREIGN KEY ("templateItemId") REFERENCES "InspectionTemplateItem"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionItemResult" ADD CONSTRAINT "InspectionItemResult_responsibleCleanerId_fkey" FOREIGN KEY ("responsibleCleanerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionResponse" ADD CONSTRAINT "InspectionResponse_inspectionItemResultId_fkey" FOREIGN KEY ("inspectionItemResultId") REFERENCES "InspectionItemResult"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionResponse" ADD CONSTRAINT "InspectionResponse_cleanerUserId_fkey" FOREIGN KEY ("cleanerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "InspectionResponse" ADD CONSTRAINT "InspectionResponse_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_siteId_businessId_fkey" FOREIGN KEY ("siteId", "businessId") REFERENCES "Site"("id", "businessId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_qrLabelId_fkey" FOREIGN KEY ("qrLabelId") REFERENCES "QRLabel"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_assignedCleanerId_fkey" FOREIGN KEY ("assignedCleanerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_resolvedByUserId_fkey" FOREIGN KEY ("resolvedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_dismissedByUserId_fkey" FOREIGN KEY ("dismissedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_deletedByUserId_fkey" FOREIGN KEY ("deletedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_senderUserId_fkey" FOREIGN KEY ("conversationId", "senderUserId") REFERENCES "ConversationParticipant"("conversationId", "userId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MessageRead" ADD CONSTRAINT "MessageRead_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MessageRead" ADD CONSTRAINT "MessageRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_notificationTypeId_fkey" FOREIGN KEY ("notificationTypeId") REFERENCES "NotificationType"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_notificationTypeId_fkey" FOREIGN KEY ("notificationTypeId") REFERENCES "NotificationType"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_pushSubscriptionId_fkey" FOREIGN KEY ("pushSubscriptionId") REFERENCES "PushSubscription"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
-- Apply after the Release 1 tables exist, in the same migration transaction.
-- This file does not create tables. Running it before the tables exist fails.
-- Re-running replaces the business_isolation policy and keeps FORCE as declared.
-- Do not weaken these policies in a later migration without a security review.

DO $ready$
BEGIN
  IF to_regclass('public."Business"') IS NULL OR to_regclass('public."Site"') IS NULL THEN
    RAISE EXCEPTION 'business-policies.sql runs after the business tables are created';
  END IF;
END
$ready$;

SELECT public.apply_business_root_rls('public."Business"');

SELECT public.apply_direct_business_rls('public."UserRole"');
SELECT public.apply_direct_business_rls('public."BusinessOwnerProfile"');
SELECT public.apply_direct_business_rls('public."SupervisorProfile"');
SELECT public.apply_direct_business_rls('public."ReceptionistProfile"');
SELECT public.apply_direct_business_rls('public."CleanerProfile"');
SELECT public.apply_direct_business_rls('public."Equipment"');
SELECT public.apply_direct_business_rls('public."SupplyItem"');
SELECT public.apply_direct_business_rls('public."SupplyRequest"');
SELECT public.apply_direct_business_rls('public."Attachment"');
SELECT public.apply_direct_business_rls('public."AuditEvent"');
SELECT public.apply_direct_business_rls('public."Invitation"');
SELECT public.apply_direct_business_rls('public."Conversation"');
SELECT public.apply_direct_business_rls('public."NotificationPreference"');
SELECT public.apply_direct_business_rls('public."Subscription"');

SELECT public.apply_business_rls(
  'public."Site"',
  '"businessId" = public.current_business_id()',
  $check$
    "businessId" = public.current_business_id()
    AND (
      "supervisorId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."SupervisorProfile" AS profile
        WHERE profile."userId" = "supervisorId"
          AND profile."businessId" = "businessId"
      )
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."PublicReport"',
  '"businessId" = public.current_business_id()',
  $check$
    "businessId" = public.current_business_id()
    AND (
      "qrLabelId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."QRLabel" AS label
        WHERE label.id = "qrLabelId"
          AND label."siteId" = "siteId"
      )
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Notification"',
  '"businessId" = public.current_business_id()',
  $check$
    "businessId" = public.current_business_id()
    AND EXISTS (
      SELECT 1
      FROM public."UserRole" AS membership
      WHERE membership."userId" = "recipientUserId"
        AND membership."businessId" = "businessId"
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."OutboxEvent"',
  '"businessId" IS NOT NULL AND "businessId" = public.current_business_id()',
  '"businessId" IS NOT NULL AND "businessId" = public.current_business_id()',
  true
);

-- QRLabel is readable by app_owner without a business context so
-- submit_public_report can resolve a token. Runtime roles stay on the
-- business policy. See submit-public-report.sql.
SELECT public.apply_business_rls(
  'public."QRLabel"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."ShiftSchedule"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."SiteAssignment"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."ShiftSchedule" AS schedule
      JOIN public."Site" AS site ON site.id = schedule."siteId"
      WHERE schedule.id = "shiftScheduleId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."CleanerProfile" AS cleaner
      WHERE cleaner."userId" = "cleanerUserId"
        AND cleaner."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."ShiftSchedule" AS schedule
      JOIN public."Site" AS site ON site.id = schedule."siteId"
      WHERE schedule.id = "shiftScheduleId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."CleanerProfile" AS cleaner
      WHERE cleaner."userId" = "cleanerUserId"
        AND cleaner."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Attendance"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      JOIN public."SiteAssignment" AS assignment ON assignment.id = "siteAssignmentId"
      JOIN public."ShiftSchedule" AS schedule ON schedule.id = assignment."shiftScheduleId"
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
        AND schedule."siteId" = site.id
        AND assignment."cleanerUserId" = "cleanerUserId"
        AND ("shiftScheduleId" IS NULL OR "shiftScheduleId" = assignment."shiftScheduleId")
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      JOIN public."SiteAssignment" AS assignment ON assignment.id = "siteAssignmentId"
      JOIN public."ShiftSchedule" AS schedule ON schedule.id = assignment."shiftScheduleId"
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
        AND schedule."siteId" = site.id
        AND assignment."cleanerUserId" = "cleanerUserId"
        AND ("shiftScheduleId" IS NULL OR "shiftScheduleId" = assignment."shiftScheduleId")
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."QRReplacement"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."QRLabel" AS label
      WHERE label.id = "oldQRLabelId"
        AND label."siteId" = "siteId"
    )
    AND (
      "newQRLabelId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."QRLabel" AS label
        WHERE label.id = "newQRLabelId"
          AND label."siteId" = "siteId"
      )
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."QRLabel" AS label
      WHERE label.id = "oldQRLabelId"
        AND label."siteId" = "siteId"
    )
    AND (
      "newQRLabelId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."QRLabel" AS label
        WHERE label.id = "newQRLabelId"
          AND label."siteId" = "siteId"
      )
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."EquipmentFault"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
        AND equipment."siteId" = "siteId"
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
        AND equipment."siteId" = "siteId"
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."EquipmentQRLabel"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."SupplyRequestLine"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."SupplyRequest" AS request
      JOIN public."SupplyItem" AS item ON item.id = "supplyItemId"
      WHERE request.id = "supplyRequestId"
        AND request."businessId" = public.current_business_id()
        AND item."businessId" = request."businessId"
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."SupplyRequest" AS request
      JOIN public."SupplyItem" AS item ON item.id = "supplyItemId"
      WHERE request.id = "supplyRequestId"
        AND request."businessId" = public.current_business_id()
        AND item."businessId" = request."businessId"
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionTemplate"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionTemplateItem"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."InspectionTemplate" AS template
      JOIN public."Site" AS site ON site.id = template."siteId"
      WHERE template.id = "templateId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."InspectionTemplate" AS template
      JOIN public."Site" AS site ON site.id = template."siteId"
      WHERE template.id = "templateId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Inspection"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionItemResult"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Inspection" AS inspection
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE inspection.id = "inspectionId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Inspection" AS inspection
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE inspection.id = "inspectionId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionResponse"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."InspectionItemResult" AS item
      JOIN public."Inspection" AS inspection ON inspection.id = item."inspectionId"
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE item.id = "inspectionItemResultId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."InspectionItemResult" AS item
      JOIN public."Inspection" AS inspection ON inspection.id = item."inspectionId"
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE item.id = "inspectionItemResultId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."ConversationParticipant"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."UserRole" AS membership
      WHERE membership."userId" = "userId"
        AND membership."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."UserRole" AS membership
      WHERE membership."userId" = "userId"
        AND membership."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Message"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."MessageRead"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Message" AS message
      JOIN public."Conversation" AS conversation ON conversation.id = message."conversationId"
      WHERE message.id = "messageId"
        AND conversation."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Message" AS message
      JOIN public."Conversation" AS conversation ON conversation.id = message."conversationId"
      WHERE message.id = "messageId"
        AND conversation."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."NotificationDelivery"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Notification" AS notification
      WHERE notification.id = "notificationId"
        AND notification."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Notification" AS notification
      WHERE notification.id = "notificationId"
        AND notification."businessId" = public.current_business_id()
    )
  $check$,
  true
);
-- Include this in the same Prisma migration that creates AuditEvent, after
-- CREATE TABLE and before the migration commits. Prisma runs a migration in
-- one transaction, so runtime roles never see a committed table that still
-- allows UPDATE, DELETE, or TRUNCATE.
--
-- Repeat runs of infrastructure/postgres/scripts/provision-roles.sql apply
-- the same grants. Event triggers are not used: Azure Flexible Server does
-- not give the application a superuser.

REVOKE ALL ON TABLE public."AuditEvent" FROM PUBLIC, app_public_report;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."AuditEvent" FROM app_api, app_worker, app_reporting, app_public_report, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public."AuditEvent" FROM app_reporting;
GRANT SELECT, INSERT ON TABLE public."AuditEvent" TO app_api, app_worker;
GRANT SELECT ON TABLE public."AuditEvent" TO app_reporting;
-- Install in the same migration that creates QRLabel, Site, and PublicReport,
-- after prisma/rls/business-policies.sql.
--
-- The function resolves the business from the active label. The caller cannot
-- pass a business id. app_owner can read Site and QRLabel before that context
-- exists; runtime roles cannot. Writes remain business-checked.

DO $ready$
BEGIN
  IF to_regclass('public."QRLabel"') IS NULL
     OR to_regclass('public."Site"') IS NULL
     OR to_regclass('public."PublicReport"') IS NULL THEN
    RAISE EXCEPTION 'submit-public-report.sql runs after QRLabel, Site, and PublicReport exist';
  END IF;
END
$ready$;

DROP POLICY IF EXISTS owner_token_lookup ON public."QRLabel";
CREATE POLICY owner_token_lookup ON public."QRLabel"
  FOR SELECT
  TO app_owner
  USING (true);

DROP POLICY IF EXISTS owner_token_lookup ON public."Site";
CREATE POLICY owner_token_lookup ON public."Site"
  FOR SELECT
  TO app_owner
  USING (true);

CREATE OR REPLACE FUNCTION public.submit_public_report(
  p_token_hash text,
  p_report_type text,
  p_description text,
  p_location_detail text,
  p_reporter_name text,
  p_reporter_email text,
  p_reporter_phone text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  label_id uuid;
  site_id uuid;
  business_id uuid;
  report_id uuid;
  matches integer;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.btrim(p_token_hash) = ''
     OR p_description IS NULL OR pg_catalog.btrim(p_description) = '' THEN
    RAISE EXCEPTION 'public report token and description are required'
      USING ERRCODE = '22023';
  END IF;

  SELECT count(*)
    INTO matches
  FROM public."QRLabel" AS label
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  IF matches <> 1 THEN
    RAISE EXCEPTION 'public report token is not an active site label'
      USING ERRCODE = '22023';
  END IF;

  SELECT label.id, label."siteId", site."businessId"
    INTO label_id, site_id, business_id
  FROM public."QRLabel" AS label
  JOIN public."Site" AS site ON site.id = label."siteId"
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  PERFORM pg_catalog.set_config('app.business_id', business_id::text, true);

  INSERT INTO public."PublicReport" (
    "businessId",
    "siteId",
    "qrLabelId",
    "reportType",
    description,
    "locationDetail",
    "reporterName",
    "reporterEmail",
    "reporterPhone"
  ) VALUES (
    business_id,
    site_id,
    label_id,
    p_report_type::public."PublicReportType",
    p_description,
    p_location_detail,
    p_reporter_name,
    p_reporter_email,
    p_reporter_phone
  )
  RETURNING id INTO report_id;

  RETURN report_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) FROM app_api, app_worker, app_reporting;
GRANT EXECUTE ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) TO app_public_report;

COMMENT ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) IS
  'Anonymous public report. The business comes from the active QR label, not from the caller.';
