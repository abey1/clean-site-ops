import { randomUUID } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";
import { openBlobStore } from "./blob-store.js";

const supervisorRoles = ["SUPERVISOR"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SavedInspection = {
  inspectionId: string;
  siteName: string;
  templateName: string;
};

export type ListedSavedInspections =
  | { outcome: "listed"; inspections: SavedInspection[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type InspectionPhotograph =
  | { outcome: "authorised"; attachmentId: string; uploadUrl: string; expiresAt: string }
  | { error: "session" | "forbidden" | "inspection" | "limit" | "subscription" | "business" | "storage" };

/**
 * Saved inspections this supervisor can photograph.
 * The inspection row already exists before any photograph is added.
 */
export async function listSavedInspections(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedSavedInspections> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  let blocked: ListedSavedInspections | null = null;
  const inspections = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.inspection.findMany({
      where: {
        supervisorId: opened.userId,
        status: { not: "IN_PROGRESS" },
        site: { businessId: opened.businessId, supervisorId: opened.userId },
      },
      select: { id: true, site: { select: { siteName: true } }, template: { select: { templateName: true } } },
      orderBy: { submittedAt: "desc" },
    });
    return rows.map((row) => ({
      inspectionId: row.id,
      siteName: row.site.siteName,
      templateName: row.template.templateName,
    }));
  });
  if (inspections === null) return blocked ?? { error: "business" };
  return { outcome: "listed", inspections };
}

/**
 * Authorise one photograph for a saved inspection.
 * A supplied attachment id retries that upload. A fourth photograph is rejected.
 * Every photograph on the inspection shares the same maximum of three.
 */
export async function authoriseInspectionPhotograph(input: {
  sessionId: unknown;
  membershipId: unknown;
  inspectionId: unknown;
  attachmentId?: unknown;
  now?: Date;
}): Promise<InspectionPhotograph> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  if (typeof input.inspectionId !== "string" || !uuidPattern.test(input.inspectionId)) return { error: "inspection" };
  const retryId = input.attachmentId === undefined || input.attachmentId === null || input.attachmentId === ""
    ? null
    : input.attachmentId;
  if (retryId !== null && (typeof retryId !== "string" || !uuidPattern.test(retryId))) return { error: "inspection" };
  const inspectionId = input.inspectionId;
  let reserved: { attachmentId: string; storageKey: string } | { error: "inspection" | "subscription" | "business" };
  try {
    reserved = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) return { error: gate };
      const inspection = await savedInspection(tx, opened.businessId, opened.userId, inspectionId);
      if (inspection === null) return { error: "inspection" as const };
      if (retryId !== null) {
        const existing = await tx.attachment.findFirst({
          where: {
            id: retryId,
            businessId: opened.businessId,
            entityType: "Inspection",
            entityId: inspection.id,
            uploadedByUserId: opened.userId,
            deletedAt: null,
            status: { in: ["PENDING_UPLOAD", "PROCESSING", "FAILED"] },
          },
          select: { id: true, storageKey: true },
        });
        if (existing === null) return { error: "inspection" as const };
        await tx.attachment.update({ where: { id: existing.id }, data: { status: "PENDING_UPLOAD" } });
        return { attachmentId: existing.id, storageKey: existing.storageKey };
      }
      const attachmentId = randomUUID();
      const storageKey = `businesses/${opened.businessId}/attachments/${attachmentId}/original`;
      await tx.attachment.create({
        data: {
          id: attachmentId,
          businessId: opened.businessId,
          entityType: "Inspection",
          entityId: inspection.id,
          storageKey,
          mimeType: "application/octet-stream",
          status: "PENDING_UPLOAD",
          uploadedByUserId: opened.userId,
        },
      });
      return { attachmentId, storageKey };
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("at most three photographs")) return { error: "limit" };
    throw error;
  }
  if ("error" in reserved) return reserved;
  try {
    const expiresAt = new Date(now.getTime() + uploadAuthorisationSeconds() * 1000);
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

/** Queue validation for a photograph that was already uploaded. */
export async function markInspectionPhotographReady(input: {
  sessionId: unknown;
  membershipId: unknown;
  inspectionId: unknown;
  attachmentId: unknown;
  now?: Date;
}): Promise<{ outcome: "queued" } | { error: "session" | "forbidden" | "inspection" | "subscription" | "business" }> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  if (typeof input.inspectionId !== "string" || !uuidPattern.test(input.inspectionId)) return { error: "inspection" };
  if (typeof input.attachmentId !== "string" || !uuidPattern.test(input.attachmentId)) return { error: "inspection" };
  const inspectionId = input.inspectionId;
  const attachmentId = input.attachmentId;
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) return { error: gate };
    const inspection = await savedInspection(tx, opened.businessId, opened.userId, inspectionId);
    if (inspection === null) return { error: "inspection" };
    const attachment = await tx.attachment.findFirst({
      where: {
        id: attachmentId,
        businessId: opened.businessId,
        entityType: "Inspection",
        entityId: inspection.id,
        uploadedByUserId: opened.userId,
        deletedAt: null,
        status: { in: ["PENDING_UPLOAD", "FAILED"] },
      },
      select: { id: true },
    });
    if (attachment === null) return { error: "inspection" };
    await tx.attachment.update({ where: { id: attachment.id }, data: { status: "PROCESSING" } });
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

async function savedInspection(
  tx: Prisma.TransactionClient,
  businessId: string,
  userId: string,
  inspectionId: string,
) {
  return tx.inspection.findFirst({
    where: {
      id: inspectionId,
      supervisorId: userId,
      status: { not: "IN_PROGRESS" },
      site: { businessId, supervisorId: userId },
    },
    select: { id: true },
  });
}

function uploadAuthorisationSeconds(): number {
  const raw = process.env.UPLOAD_AUTHORISATION_SECONDS?.trim() ?? "600";
  const parsed = Number(raw);
  return /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(parsed) ? parsed : 600;
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
