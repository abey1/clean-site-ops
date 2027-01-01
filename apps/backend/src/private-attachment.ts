import { randomUUID } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";
import { openBlobStore } from "./blob-store.js";
import { readApiSettings } from "./api-settings.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type PhotographAuthorisation =
  | { outcome: "authorised"; attachmentId: string; uploadUrl: string; expiresAt: string }
  | { error: "session" | "forbidden" | "report" | "subscription" | "business" | "limit" | "storage" };

export type PhotographReady =
  | { outcome: "queued" }
  | { error: "session" | "forbidden" | "report" | "attachment" | "available" | "subscription" | "business" };

export type PhotographDownload =
  | { outcome: "ready"; downloadUrl: string; expiresAt: string }
  | { error: "session" | "forbidden" | "report" | "attachment" | "pending" | "subscription" | "business" | "storage" };

/**
 * Authorise one private upload for a report the member can see.
 * The browser receives one short-lived address and cannot choose the business or the path.
 * A photograph that is not available yet is reused, so a failed upload retries the same row.
 */
export async function authoriseReportPhotograph(input: {
  sessionId: unknown;
  membershipId: unknown;
  reportId: unknown;
  now?: Date;
}): Promise<PhotographAuthorisation> {
  const now = input.now ?? new Date();
  const opened = await openStaffReport(input.sessionId, input.membershipId, input.reportId, now);
  if ("error" in opened) {
    return opened;
  }
  let reserved: { attachmentId: string; storageKey: string } | { error: "business" | "subscription" | "report" };
  try {
    reserved = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) {
        return { error: gate };
      }
      const report = await visibleReport(tx, opened);
      if (report === null) {
        return { error: "report" as const };
      }
      const existing = await tx.attachment.findFirst({
        where: {
          businessId: opened.businessId,
          entityType: "PublicReport",
          entityId: report.id,
          uploadedByUserId: opened.userId,
          deletedAt: null,
          status: { in: ["PENDING_UPLOAD", "PROCESSING", "FAILED"] },
        },
        select: { id: true, storageKey: true },
      });
      if (existing !== null) {
        await tx.attachment.update({
          where: { id: existing.id },
          data: { status: "PENDING_UPLOAD" },
        });
        return { attachmentId: existing.id, storageKey: existing.storageKey };
      }
      const attachmentId = randomUUID();
      const storageKey = `businesses/${opened.businessId}/attachments/${attachmentId}/original`;
      await tx.attachment.create({
        data: {
          id: attachmentId,
          businessId: opened.businessId,
          entityType: "PublicReport",
          entityId: report.id,
          storageKey,
          mimeType: "application/octet-stream",
          status: "PENDING_UPLOAD",
          uploadedByUserId: opened.userId,
        },
      });
      return { attachmentId, storageKey };
    });
  } catch (error) {
    if (isPhotographLimit(error)) {
      return { error: "limit" };
    }
    throw error;
  }
  if ("error" in reserved) {
    return reserved;
  }
  try {
    const settings = readApiSettings();
    const expiresAt = new Date(now.getTime() + settings.uploadAuthorisationSeconds * 1000);
    const store = openBlobStore();
    await store.ensureContainer();
    return {
      outcome: "authorised",
      attachmentId: reserved.attachmentId,
      uploadUrl: store.uploadUrl(reserved.storageKey, expiresAt),
      expiresAt: expiresAt.toISOString(),
    };
  } catch {
    return { error: "storage" };
  }
}

/**
 * Ask the worker to validate bytes that were already uploaded.
 * This does not mark the photograph available.
 */
export async function markReportPhotographReady(input: {
  sessionId: unknown;
  membershipId: unknown;
  reportId: unknown;
  attachmentId: unknown;
  now?: Date;
}): Promise<PhotographReady> {
  const now = input.now ?? new Date();
  const attachmentId = input.attachmentId;
  if (typeof attachmentId !== "string" || !uuidPattern.test(attachmentId)) {
    return { error: "attachment" };
  }
  const opened = await openStaffReport(input.sessionId, input.membershipId, input.reportId, now);
  if ("error" in opened) {
    return opened;
  }
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      return { error: gate };
    }
    const report = await visibleReport(tx, opened);
    if (report === null) {
      return { error: "report" };
    }
    const attachment = await tx.attachment.findFirst({
      where: {
        id: attachmentId,
        businessId: opened.businessId,
        entityType: "PublicReport",
        entityId: report.id,
        uploadedByUserId: opened.userId,
        deletedAt: null,
      },
      select: { id: true, status: true },
    });
    if (attachment === null) {
      return { error: "attachment" };
    }
    if (attachment.status === "AVAILABLE") {
      return { error: "available" };
    }
    if (attachment.status === "PENDING_UPLOAD" || attachment.status === "FAILED") {
      await tx.attachment.update({
        where: { id: attachment.id },
        data: { status: "PROCESSING" },
      });
    }
    await enqueueOutboxEvent(tx, {
      businessId: opened.businessId,
      eventType: "ATTACHMENT_UPLOADED",
      entityType: "Attachment",
      entityId: attachment.id,
      deduplicationKey: `attachment-finalise:${attachment.id}`,
    });
    return { outcome: "queued" };
  });
}

/**
 * A download address lasts only for an available photograph.
 */
export async function authoriseReportPhotographDownload(input: {
  sessionId: unknown;
  membershipId: unknown;
  reportId: unknown;
  attachmentId: unknown;
  now?: Date;
}): Promise<PhotographDownload> {
  const now = input.now ?? new Date();
  const attachmentId = input.attachmentId;
  if (typeof attachmentId !== "string" || !uuidPattern.test(attachmentId)) {
    return { error: "attachment" };
  }
  const opened = await openStaffReport(input.sessionId, input.membershipId, input.reportId, now);
  if ("error" in opened) {
    return opened;
  }
  const stored = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      return { ok: false as const, error: gate };
    }
    const report = await visibleReport(tx, opened);
    if (report === null) {
      return { ok: false as const, error: "report" as const };
    }
    const attachment = await tx.attachment.findFirst({
      where: {
        id: attachmentId,
        businessId: opened.businessId,
        entityType: "PublicReport",
        entityId: report.id,
        deletedAt: null,
      },
      select: { status: true, storageKey: true },
    });
    if (attachment === null) {
      return { ok: false as const, error: "attachment" as const };
    }
    if (attachment.status !== "AVAILABLE") {
      return { ok: false as const, error: "pending" as const };
    }
    return { ok: true as const, storageKey: attachment.storageKey };
  });
  if (!stored.ok) {
    return { error: stored.error };
  }
  try {
    const settings = readApiSettings();
    const expiresAt = new Date(now.getTime() + settings.downloadAuthorisationSeconds * 1000);
    return {
      outcome: "ready",
      downloadUrl: openBlobStore().downloadUrl(stored.storageKey, expiresAt),
      expiresAt: expiresAt.toISOString(),
    };
  } catch {
    return { error: "storage" };
  }
}

async function openStaffReport(
  sessionId: unknown,
  membershipId: unknown,
  reportId: unknown,
  now: Date,
): Promise<
  { businessId: string; userId: string; role: string; reportId: string } | { error: "session" | "forbidden" | "report" }
> {
  if (typeof reportId !== "string" || !uuidPattern.test(reportId)) {
    return { error: "report" };
  }
  const opened = await openInviteMembership(sessionId, membershipId, now, staffRoles);
  if ("error" in opened) {
    return opened.error === "forbidden" ? { error: "forbidden" } : { error: "session" };
  }
  return { ...opened, reportId };
}

async function visibleReport(
  tx: Prisma.TransactionClient,
  opened: { businessId: string; userId: string; role: string; reportId: string },
) {
  const report = await tx.publicReport.findFirst({
    where: {
      id: opened.reportId,
      businessId: opened.businessId,
      ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
      ...(opened.role === "CLEANER" ? { assignedCleanerId: opened.userId, status: "IN_PROGRESS" as const } : {}),
    },
    select: { id: true },
  });
  return report;
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { status: true },
  });
  if (business === null || business.status !== "ACTIVE") {
    return "business";
  }
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false }
    : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}

function isPhotographLimit(error: unknown): boolean {
  return error instanceof Error && error.message.includes("at most three photographs");
}
