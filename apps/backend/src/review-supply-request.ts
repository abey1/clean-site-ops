import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";

const reviewRoles = ["BUSINESS_OWNER", "SUPERVISOR"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const openStatuses = ["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED"] as const;
const actions = ["amend", "changes", "approve", "decline"] as const;

type ReviewAction = (typeof actions)[number];

export type SupplyRequestList =
  | {
      outcome: "listed";
      requests: Array<{
        id: string;
        status: string;
        siteName: string;
        requestedByUserId: string;
        requestedByName: string;
        lines: Array<{
          id: string;
          itemName: string;
          unitOfMeasure: string;
          requestedQuantity: string;
          approvedQuantity: string | null;
        }>;
      }>;
    }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type DecidedSupplyRequest =
  | { outcome: "decided"; requestId: string; status: string }
  | { error: "session" | "forbidden" | "missing" | "closed" | "notes" | "item" | "subscription" | "business" };

/**
 * Requests the owner can see for the business, or the supervisor can see on their sites.
 */
export async function listSupplyRequests(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<SupplyRequestList> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, reviewRoles);
  if ("error" in opened) return opened;
  let blocked: SupplyRequestList | null = null;
  const requests = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.supplyRequest.findMany({
      where: {
        businessId: opened.businessId,
        ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
      },
      orderBy: { submittedAt: "desc" },
      select: {
        id: true,
        status: true,
        site: { select: { siteName: true } },
        requestedByUserId: true,
        requestedBy: { select: { name: true } },
        lines: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            requestedQuantity: true,
            approvedQuantity: true,
            unitOfMeasureSnapshot: true,
            supplyItem: { select: { itemName: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      siteName: row.site.siteName,
      requestedByUserId: row.requestedByUserId,
      requestedByName: row.requestedBy.name,
      lines: row.lines.map((line) => ({
        id: line.id,
        itemName: line.supplyItem.itemName,
        unitOfMeasure: line.unitOfMeasureSnapshot,
        requestedQuantity: line.requestedQuantity.toString(),
        approvedQuantity: line.approvedQuantity === null ? null : line.approvedQuantity.toString(),
      })),
    }));
  });
  if (requests === null) return blocked ?? { error: "forbidden" };
  return { outcome: "listed", requests };
}

/**
 * Amend quantities, request changes, approve, or decline. Both quantities stay on the line.
 * The audit row and the outbox row commit with the decision.
 */
export async function decideSupplyRequest(input: {
  sessionId: unknown;
  membershipId: unknown;
  requestId: unknown;
  action: unknown;
  notes?: unknown;
  lines?: unknown;
  now?: Date;
}): Promise<DecidedSupplyRequest> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, reviewRoles);
  if ("error" in opened) return opened;
  if (typeof input.requestId !== "string" || !uuidPattern.test(input.requestId)) return { error: "missing" };
  if (typeof input.action !== "string" || !actions.includes(input.action as ReviewAction)) return { error: "item" };
  const action = input.action as ReviewAction;
  const notes = optional(input.notes, 4000);
  if (notes === "invalid") return { error: "notes" };
  if ((action === "changes" || action === "decline") && notes === null) return { error: "notes" };
  const amendments = action === "amend" || action === "approve"
    ? input.lines === undefined ? [] : readAmendments(input.lines)
    : [];
  if (amendments === null) return { error: "item" };
  const requestId = input.requestId;
  let blocked: DecidedSupplyRequest | null = null;
  const decided = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.supplyRequest.findFirst({
      where: {
        id: requestId,
        businessId: opened.businessId,
        ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
      },
      select: {
        id: true,
        status: true,
        lines: { select: { id: true, requestedQuantity: true, approvedQuantity: true } },
      },
    });
    if (current === null) {
      blocked = { error: "missing" };
      return null;
    }
    if (!openStatuses.includes(current.status as (typeof openStatuses)[number])) {
      blocked = { error: "closed" };
      return null;
    }
    const nextStatus = action === "amend"
      ? "UNDER_REVIEW"
      : action === "changes"
        ? "CHANGES_REQUESTED"
        : action === "approve"
          ? "APPROVED"
          : "DECLINED";
    if (action === "amend" || action === "approve") {
      const known = new Set(current.lines.map((line) => line.id));
      if (action === "amend" && amendments.length === 0) {
        blocked = { error: "item" };
        return null;
      }
      if (amendments.some((line) => !known.has(line.lineId))) {
        blocked = { error: "item" };
        return null;
      }
      for (const line of amendments) {
        await tx.supplyRequestLine.update({
          where: { id: line.lineId },
          data: {
            approvedQuantity: line.quantity,
            ...(action === "amend" ? { amendedByUserId: opened.userId, amendedAt: now } : {}),
          },
        });
      }
    }
    if (action === "approve") {
      const covered = new Set(amendments.map((line) => line.lineId));
      for (const line of current.lines) {
        if (line.approvedQuantity !== null || covered.has(line.id)) continue;
        await tx.supplyRequestLine.update({
          where: { id: line.id },
          data: { approvedQuantity: line.requestedQuantity.toString() },
        });
      }
    }
    await tx.supplyRequest.update({
      where: { id: current.id },
      data: {
        status: nextStatus,
        reviewedByUserId: opened.userId,
        reviewedAt: now,
        decisionNotes: notes,
        ...(action === "approve" ? { approvedByUserId: opened.userId, approvedAt: now } : {}),
      },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "SupplyRequest",
      entityId: current.id,
      action: auditAction(action),
      reason: notes,
      beforeData: { status: current.status },
      afterData: { status: nextStatus },
    });
    await enqueueOutboxEvent(tx, {
      businessId: opened.businessId,
      eventType: "SUPPLY_REQUEST_DECIDED",
      entityType: "SupplyRequest",
      entityId: current.id,
      deduplicationKey: `supply-decision:${current.id}:${action}:${now.toISOString()}`,
      payload: { status: nextStatus },
    });
    return { requestId: current.id, status: nextStatus };
  });
  if (decided === null) return blocked ?? { error: "missing" };
  return { outcome: "decided", requestId: decided.requestId, status: decided.status };
}

function auditAction(action: ReviewAction): string {
  if (action === "amend") return "SUPPLY_REQUEST_AMENDED";
  if (action === "changes") return "SUPPLY_REQUEST_CHANGES_REQUESTED";
  if (action === "approve") return "SUPPLY_REQUEST_APPROVED";
  return "SUPPLY_REQUEST_DECLINED";
}

function readAmendments(value: unknown): Array<{ lineId: string; quantity: string }> | null {
  if (!Array.isArray(value)) return null;
  const lines: Array<{ lineId: string; quantity: string }> = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") return null;
    const record = entry as Record<string, unknown>;
    if (typeof record["lineId"] !== "string" || !uuidPattern.test(record["lineId"])) return null;
    const quantity = readQuantity(record["approvedQuantity"]);
    if (quantity === null) return null;
    lines.push({ lineId: record["lineId"], quantity });
  }
  return lines;
}

function readQuantity(value: unknown): string | null {
  const raw = typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 99999999.99) return null;
  return parsed.toFixed(2);
}

function optional(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > max) return "invalid";
  return trimmed;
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
