import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const cleanerRoles = ["CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RequestSites =
  | { outcome: "listed"; sites: Array<{ id: string; siteName: string }> }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type SubmittedSupplyRequest =
  | { outcome: "submitted"; requestId: string }
  | { error: "session" | "forbidden" | "site" | "item" | "subscription" | "business" };

/**
 * Sites the cleaner is assigned to today. A supply request does not scan a QR code.
 */
export async function listRequestSites(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<RequestSites> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  let blocked: RequestSites | null = null;
  const sites = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const siteIds = await assignedSiteIds(tx, opened.businessId, opened.userId, now);
    if (siteIds.length === 0) return [];
    return tx.site.findMany({
      where: { id: { in: siteIds }, businessId: opened.businessId, status: "ACTIVE" },
      orderBy: { siteName: "asc" },
      select: { id: true, siteName: true },
    });
  });
  if (sites === null) return blocked ?? { error: "forbidden" };
  return { outcome: "listed", sites };
}

/**
 * Save a SUBMITTED request for an assigned site and active catalogue quantities.
 */
export async function requestSupplies(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  lines: unknown;
  now?: Date;
}): Promise<SubmittedSupplyRequest> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) return opened;
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) return { error: "site" };
  const lines = readLines(input.lines);
  if (lines === null) return { error: "item" };
  const siteId = input.siteId;
  let blocked: SubmittedSupplyRequest | null = null;
  const requestId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const siteIds = await assignedSiteIds(tx, opened.businessId, opened.userId, now);
    if (!siteIds.includes(siteId)) {
      blocked = { error: "site" };
      return null;
    }
    const items = await tx.supplyItem.findMany({
      where: { id: { in: lines.map((line) => line.supplyItemId) }, businessId: opened.businessId, isActive: true },
      select: { id: true, unitOfMeasure: true },
    });
    if (items.length !== lines.length) {
      blocked = { error: "item" };
      return null;
    }
    const units = new Map(items.map((item) => [item.id, item.unitOfMeasure]));
    const created = await tx.supplyRequest.create({
      data: {
        businessId: opened.businessId,
        siteId,
        requestedByUserId: opened.userId,
        status: "SUBMITTED",
        lines: {
          create: lines.map((line) => ({
            supplyItemId: line.supplyItemId,
            requestedQuantity: line.quantity,
            unitOfMeasureSnapshot: units.get(line.supplyItemId) ?? "",
          })),
        },
      },
      select: { id: true },
    });
    return created.id;
  });
  if (requestId === null) return blocked ?? { error: "site" };
  return { outcome: "submitted", requestId };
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
      shiftSchedule: { status: "ACTIVE", site: { businessId, status: "ACTIVE" } },
    },
    select: {
      startDate: true,
      endDate: true,
      shiftSchedule: { select: { siteId: true, site: { select: { timezone: true } } } },
    },
  });
  const siteIds = new Set<string>();
  for (const row of rows) {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: row.shiftSchedule.site.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    const start = row.startDate.toISOString().slice(0, 10);
    const end = row.endDate === null ? null : row.endDate.toISOString().slice(0, 10);
    if (start <= today && (end === null || end >= today)) siteIds.add(row.shiftSchedule.siteId);
  }
  return [...siteIds];
}

function readLines(value: unknown): Array<{ supplyItemId: string; quantity: string }> | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null;
  const lines: Array<{ supplyItemId: string; quantity: string }> = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") return null;
    const record = entry as Record<string, unknown>;
    if (typeof record["supplyItemId"] !== "string" || !uuidPattern.test(record["supplyItemId"])) return null;
    if (seen.has(record["supplyItemId"])) return null;
    seen.add(record["supplyItemId"]);
    const quantity = readQuantity(record["quantity"]);
    if (quantity === null) return null;
    lines.push({ supplyItemId: record["supplyItemId"], quantity });
  }
  return lines;
}

function readQuantity(value: unknown): string | null {
  const raw = typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 99999999.99) return null;
  return parsed.toFixed(2);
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
