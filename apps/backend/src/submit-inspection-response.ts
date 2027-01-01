import { randomUUID } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";
import { openBlobStore } from "./blob-store.js";

const cleanerRoles = ["CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AssignedItem = {
  resultId: string;
  siteId: string;
  siteName: string;
  itemLabel: string;
  issueNotes: string | null;
  status: string;
  createdAt: string;
};

export type ListedAssignedItems =
  | { outcome: "listed"; items: AssignedItem[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type SubmittedResponse =
  | { outcome: "submitted"; responseId: string }
  | { error: "session" | "forbidden" | "item" | "response" | "subscription" | "business" };

export type ResponsePhotograph =
  | { outcome: "authorised"; attachmentId: string; uploadUrl: string; expiresAt: string }
  | { error: "session" | "forbidden" | "response" | "limit" | "subscription" | "business" | "storage" };

export async function listAssignedInspectionItems(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedAssignedItems> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  let blocked: ListedAssignedItems | null = null;
  const items = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.inspectionItemResult.findMany({
      where: {
        responsibleCleanerId: opened.userId,
        outcome: "NEEDS_ATTENTION",
        status: { in: ["OPEN", "FURTHER_ATTENTION"] },
        inspection: { site: { businessId: opened.businessId } },
      },
      select: {
        id: true,
        issueNotes: true,
        status: true,
        createdAt: true,
        templateItem: { select: { itemLabel: true } },
        inspection: { select: { siteId: true, site: { select: { siteName: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => ({
      resultId: row.id,
      siteId: row.inspection.siteId,
      siteName: row.inspection.site.siteName,
      itemLabel: row.templateItem.itemLabel,
      issueNotes: row.issueNotes,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    }));
  });
  if (items === null) return blocked ?? { error: "business" };
  return { outcome: "listed", items };
}

/**
 * Add one response. Earlier responses stay.
 * The response row is saved before any photograph.
 */
export async function submitInspectionResponse(input: {
  sessionId: unknown;
  membershipId: unknown;
  resultId: unknown;
  responseText: unknown;
  now?: Date;
}): Promise<SubmittedResponse> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.resultId !== "string" || !uuidPattern.test(input.resultId)) return { error: "item" };
  const responseText = bounded(input.responseText, 4000);
  if (responseText === null) return { error: "response" };
  const resultId = input.resultId;
  let blocked: SubmittedResponse | null = null;
  const submitted = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const item = await assignedItem(tx, opened.businessId, opened.userId, resultId);
    if (item === null) {
      blocked = { error: "item" };
      return null;
    }
    const created = await tx.inspectionResponse.create({
      data: {
        inspectionItemResultId: item.id,
        cleanerUserId: opened.userId,
        responseText,
        respondedAt: now,
      },
      select: { id: true },
    });
    await tx.inspectionItemResult.update({
      where: { id: item.id },
      data: { status: "RESPONSE_SUBMITTED" },
    });
    return created.id;
  });
  if (submitted === null) return blocked ?? { error: "item" };
  return { outcome: "submitted", responseId: submitted };
}

export async function authoriseResponsePhotograph(input: {
  sessionId: unknown;
  membershipId: unknown;
  responseId: unknown;
  attachmentId?: unknown;
  now?: Date;
}): Promise<ResponsePhotograph> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.responseId !== "string" || !uuidPattern.test(input.responseId)) return { error: "response" };
  const retryId = blank(input.attachmentId);
  if (retryId === "invalid") return { error: "response" };
  const responseId = input.responseId;
  let reserved: { attachmentId: string; storageKey: string } | { error: "response" | "subscription" | "business" };
  try {
    reserved = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) return { error: gate };
      const response = await tx.inspectionResponse.findFirst({
        where: {
          id: responseId,
          cleanerUserId: opened.userId,
          item: { inspection: { site: { businessId: opened.businessId } } },
        },
        select: { id: true },
      });
      if (response === null) return { error: "response" as const };
      if (retryId !== null) {
        const existing = await tx.attachment.findFirst({
          where: {
            id: retryId,
            businessId: opened.businessId,
            entityType: "InspectionResponse",
            entityId: response.id,
            uploadedByUserId: opened.userId,
            deletedAt: null,
            status: { in: ["PENDING_UPLOAD", "PROCESSING", "FAILED"] },
          },
          select: { id: true, storageKey: true },
        });
        if (existing === null) return { error: "response" as const };
        await tx.attachment.update({ where: { id: existing.id }, data: { status: "PENDING_UPLOAD" } });
        return { attachmentId: existing.id, storageKey: existing.storageKey };
      }
      const attachmentId = randomUUID();
      const storageKey = `businesses/${opened.businessId}/attachments/${attachmentId}/original`;
      await tx.attachment.create({
        data: {
          id: attachmentId,
          businessId: opened.businessId,
          entityType: "InspectionResponse",
          entityId: response.id,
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

export async function markResponsePhotographReady(input: {
  sessionId: unknown;
  membershipId: unknown;
  responseId: unknown;
  attachmentId: unknown;
  now?: Date;
}): Promise<{ outcome: "queued" } | { error: "session" | "forbidden" | "response" | "subscription" | "business" }> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.responseId !== "string" || !uuidPattern.test(input.responseId)) return { error: "response" };
  if (typeof input.attachmentId !== "string" || !uuidPattern.test(input.attachmentId)) return { error: "response" };
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) return { error: gate };
    const response = await tx.inspectionResponse.findFirst({
      where: { id: input.responseId as string, cleanerUserId: opened.userId, item: { inspection: { site: { businessId: opened.businessId } } } },
      select: { id: true },
    });
    if (response === null) return { error: "response" };
    const attachment = await tx.attachment.findFirst({
      where: {
        id: input.attachmentId as string,
        businessId: opened.businessId,
        entityType: "InspectionResponse",
        entityId: response.id,
        uploadedByUserId: opened.userId,
        deletedAt: null,
        status: { in: ["PENDING_UPLOAD", "FAILED"] },
      },
      select: { id: true },
    });
    if (attachment === null) return { error: "response" };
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

async function assignedItem(tx: Prisma.TransactionClient, businessId: string, userId: string, resultId: string) {
  return tx.inspectionItemResult.findFirst({
    where: {
      id: resultId,
      responsibleCleanerId: userId,
      outcome: "NEEDS_ATTENTION",
      status: { in: ["OPEN", "FURTHER_ATTENTION"] },
      inspection: { site: { businessId } },
    },
    select: { id: true },
  });
}

function blank(value: unknown): string | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !uuidPattern.test(value)) return "invalid";
  return value;
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
  return trimmed;
}

function uploadAuthorisationSeconds(): number {
  const raw = process.env.UPLOAD_AUTHORISATION_SECONDS?.trim() ?? "600";
  const parsed = Number(raw);
  return /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(parsed) ? parsed : 600;
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
