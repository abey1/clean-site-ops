import { randomUUID } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";
import { openBlobStore } from "./blob-store.js";

const cleanerRoles = ["CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const severities = ["LOW", "MEDIUM", "HIGH"] as const;

type Severity = (typeof severities)[number];

export type ReportableEquipment = {
  id: string;
  siteId: string;
  siteName: string;
  equipmentName: string;
  conditionStatus: "GOOD" | "NEEDS_ATTENTION" | "OUT_OF_SERVICE" | "RETIRED";
};

export type ListedReportableEquipment =
  | { outcome: "listed"; equipment: ReportableEquipment[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type ReportedFault =
  | { outcome: "reported"; faultId: string }
  | { error: "session" | "forbidden" | "equipment" | "fault" | "subscription" | "business" };

export type FaultPhotograph =
  | { outcome: "authorised"; attachmentId: string; uploadUrl: string; expiresAt: string }
  | { error: "session" | "forbidden" | "fault" | "limit" | "subscription" | "business" | "storage" };

/**
 * Equipment a signed-in cleaner can report, from sites covered by an active assignment.
 * No site QR is required.
 */
export async function listReportableEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedReportableEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  let blocked: ListedReportableEquipment | null = null;
  const equipment = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const siteIds = await assignedSiteIds(tx, opened.businessId, opened.userId, now);
    return tx.equipment.findMany({
      where: { businessId: opened.businessId, siteId: { in: siteIds } },
      orderBy: [{ equipmentName: "asc" }, { id: "asc" }],
      select: {
        id: true,
        equipmentName: true,
        conditionStatus: true,
        siteId: true,
        site: { select: { siteName: true } },
      },
    });
  });
  if (equipment === null) return blocked ?? { error: "business" };
  return {
    outcome: "listed",
    equipment: equipment.map((row) => ({
      id: row.id,
      siteId: row.siteId,
      siteName: row.site.siteName,
      equipmentName: row.equipmentName,
      conditionStatus: row.conditionStatus,
    })),
  };
}

/**
 * Save one PENDING fault before any photograph is uploaded.
 * The site comes from the equipment. The cleaner cannot choose the business.
 */
export async function reportEquipmentFault(input: {
  sessionId: unknown;
  membershipId: unknown;
  equipmentId: unknown;
  faultTitle: unknown;
  description: unknown;
  severity?: unknown;
  now?: Date;
}): Promise<ReportedFault> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.equipmentId !== "string" || !uuidPattern.test(input.equipmentId)) return { error: "equipment" };
  const equipmentId = input.equipmentId;
  const faultTitle = bounded(input.faultTitle, 160);
  const description = bounded(input.description, 4000);
  if (faultTitle === null || description === null) return { error: "fault" };
  const severity = readSeverity(input.severity);
  if (severity === "invalid") return { error: "fault" };
  let blocked: ReportedFault | null = null;
  const faultId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const siteIds = await assignedSiteIds(tx, opened.businessId, opened.userId, now);
    const equipment = await tx.equipment.findFirst({
      where: { id: equipmentId, businessId: opened.businessId, siteId: { in: siteIds } },
      select: { id: true, siteId: true },
    });
    if (equipment === null) {
      blocked = { error: "equipment" };
      return null;
    }
    const created = await tx.equipmentFault.create({
      data: {
        equipmentId: equipment.id,
        siteId: equipment.siteId,
        reportedByUserId: opened.userId,
        faultTitle,
        description,
        severity,
        status: "PENDING",
        reportedAt: now,
      },
      select: { id: true },
    });
    return created.id;
  });
  if (faultId === null) return blocked ?? { error: "equipment" };
  return { outcome: "reported", faultId };
}

/**
 * Authorise one photograph for a fault this cleaner just reported.
 * A supplied attachment id retries that upload. A fourth photograph is rejected.
 */
export async function authoriseFaultPhotograph(input: {
  sessionId: unknown;
  membershipId: unknown;
  faultId: unknown;
  attachmentId?: unknown;
  now?: Date;
}): Promise<FaultPhotograph> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.faultId !== "string" || !uuidPattern.test(input.faultId)) return { error: "fault" };
  const faultId = input.faultId;
  const retryId = input.attachmentId === undefined || input.attachmentId === null || input.attachmentId === ""
    ? null
    : input.attachmentId;
  if (retryId !== null && (typeof retryId !== "string" || !uuidPattern.test(retryId))) return { error: "fault" };
  let reserved: { attachmentId: string; storageKey: string } | { error: "fault" | "subscription" | "business" };
  try {
    reserved = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) return { error: gate };
      const fault = await tx.equipmentFault.findFirst({
        where: {
          id: faultId,
          reportedByUserId: opened.userId,
          status: "PENDING",
          equipment: { businessId: opened.businessId },
        },
        select: { id: true },
      });
      if (fault === null) return { error: "fault" as const };
      if (retryId !== null) {
        const existing = await tx.attachment.findFirst({
          where: {
            id: retryId,
            businessId: opened.businessId,
            entityType: "EquipmentFault",
            entityId: fault.id,
            uploadedByUserId: opened.userId,
            deletedAt: null,
            status: { in: ["PENDING_UPLOAD", "PROCESSING", "FAILED"] },
          },
          select: { id: true, storageKey: true },
        });
        if (existing === null) return { error: "fault" as const };
        await tx.attachment.update({ where: { id: existing.id }, data: { status: "PENDING_UPLOAD" } });
        return { attachmentId: existing.id, storageKey: existing.storageKey };
      }
      const attachmentId = randomUUID();
      const storageKey = `businesses/${opened.businessId}/attachments/${attachmentId}/original`;
      await tx.attachment.create({
        data: {
          id: attachmentId,
          businessId: opened.businessId,
          entityType: "EquipmentFault",
          entityId: fault.id,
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
export async function markFaultPhotographReady(input: {
  sessionId: unknown;
  membershipId: unknown;
  faultId: unknown;
  attachmentId: unknown;
  now?: Date;
}): Promise<{ outcome: "queued" } | { error: "session" | "forbidden" | "fault" | "subscription" | "business" }> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.faultId !== "string" || !uuidPattern.test(input.faultId)) return { error: "fault" };
  if (typeof input.attachmentId !== "string" || !uuidPattern.test(input.attachmentId)) return { error: "fault" };
  const faultId = input.faultId;
  const attachmentId = input.attachmentId;
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) return { error: gate };
    const attachment = await tx.attachment.findFirst({
      where: {
        id: attachmentId,
        businessId: opened.businessId,
        entityType: "EquipmentFault",
        entityId: faultId,
        uploadedByUserId: opened.userId,
        deletedAt: null,
        status: { in: ["PENDING_UPLOAD", "FAILED"] },
      },
      select: { id: true },
    });
    if (attachment === null) return { error: "fault" };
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

async function assignedSiteIds(
  tx: Prisma.TransactionClient,
  businessId: string,
  userId: string,
  now: Date,
): Promise<string[]> {
  const rows = await tx.siteAssignment.findMany({
    where: {
      cleanerUserId: userId,
      assignmentStatus: "ACTIVE",
      shiftSchedule: {
        status: "ACTIVE",
        site: { businessId, status: "ACTIVE" },
      },
    },
    select: {
      startDate: true,
      endDate: true,
      shiftSchedule: { select: { siteId: true, site: { select: { timezone: true } } } },
    },
  });
  const siteIds = new Set<string>();
  for (const row of rows) {
    const today = calendarDate(now, row.shiftSchedule.site.timezone);
    const start = row.startDate.toISOString().slice(0, 10);
    const end = row.endDate === null ? null : row.endDate.toISOString().slice(0, 10);
    if (start <= today && (end === null || end >= today)) siteIds.add(row.shiftSchedule.siteId);
  }
  return [...siteIds];
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
  return trimmed;
}

function readSeverity(value: unknown): Severity | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  return severities.includes(trimmed as Severity) ? (trimmed as Severity) : "invalid";
}

function uploadAuthorisationSeconds(): number {
  const raw = process.env.UPLOAD_AUTHORISATION_SECONDS?.trim() ?? "600";
  const parsed = Number(raw);
  return /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(parsed) ? parsed : 600;
}

function calendarDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { status: true },
  });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false }
    : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
