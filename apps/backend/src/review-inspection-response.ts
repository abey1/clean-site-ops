import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const reviewRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const decisions = ["APPROVED", "FURTHER_ATTENTION"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Decision = (typeof decisions)[number];

export type PendingResponse = {
  responseId: string;
  siteName: string;
  itemLabel: string;
  responseText: string;
  cleanerUserId: string;
  cleanerName: string;
};

export type ListedPendingResponses =
  | { outcome: "listed"; responses: PendingResponse[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type ReviewedResponse =
  | { outcome: "reviewed"; responseId: string }
  | { error: "session" | "forbidden" | "response" | "decision" | "closed" | "subscription" | "business" };

export async function listPendingInspectionResponses(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedPendingResponses> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, reviewRoles);
  if ("error" in opened) return opened;
  let blocked: ListedPendingResponses | null = null;
  const responses = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.inspectionResponse.findMany({
      where: { decision: null, ...visibleResponse(opened.businessId, opened.role, opened.userId) },
      select: {
        id: true,
        responseText: true,
        cleanerUserId: true,
        cleaner: { select: { name: true } },
        item: {
          select: {
            templateItem: { select: { itemLabel: true } },
            inspection: { select: { site: { select: { siteName: true } } } },
          },
        },
      },
      orderBy: { respondedAt: "asc" },
    });
    return rows.map((row) => ({
      responseId: row.id,
      siteName: row.item.inspection.site.siteName,
      itemLabel: row.item.templateItem.itemLabel,
      responseText: row.responseText,
      cleanerUserId: row.cleanerUserId,
      cleanerName: row.cleaner.name,
    }));
  });
  if (responses === null) return blocked ?? { error: "business" };
  return { outcome: "listed", responses };
}

/**
 * Record APPROVED or FURTHER_ATTENTION.
 * The cleaner's response text is left as it was written.
 */
export async function reviewInspectionResponse(input: {
  sessionId: unknown;
  membershipId: unknown;
  responseId: unknown;
  decision: unknown;
  reviewNotes?: unknown;
  now?: Date;
}): Promise<ReviewedResponse> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, reviewRoles);
  if ("error" in opened) return opened;
  if (typeof input.responseId !== "string" || !uuidPattern.test(input.responseId)) return { error: "response" };
  if (typeof input.decision !== "string" || !decisions.includes(input.decision as Decision)) return { error: "decision" };
  const reviewNotes = optional(input.reviewNotes, 4000);
  if (reviewNotes === "invalid") return { error: "decision" };
  const decision = input.decision as Decision;
  const responseId = input.responseId;
  let blocked: ReviewedResponse | null = null;
  const reviewed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const response = await tx.inspectionResponse.findFirst({
      where: { id: responseId, ...visibleResponse(opened.businessId, opened.role, opened.userId) },
      select: { id: true, decision: true, responseText: true, inspectionItemResultId: true },
    });
    if (response === null) {
      blocked = { error: "response" };
      return null;
    }
    if (response.decision !== null) {
      blocked = { error: "closed" };
      return null;
    }
    const beforeText = response.responseText;
    await tx.inspectionResponse.update({
      where: { id: response.id },
      data: { decision, reviewNotes, reviewedByUserId: opened.userId, reviewedAt: now },
    });
    await tx.inspectionItemResult.update({
      where: { id: response.inspectionItemResultId },
      data: { status: decision },
    });
    const saved = await tx.inspectionResponse.findUnique({ where: { id: response.id }, select: { responseText: true } });
    if (saved?.responseText !== beforeText) {
      throw new Error("The inspection response text changed during review.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "InspectionResponse",
      entityId: response.id,
      action: "INSPECTION_RESPONSE_REVIEWED",
      afterData: { decision },
    });
    return response.id;
  });
  if (reviewed === null) return blocked ?? { error: "response" };
  return { outcome: "reviewed", responseId: reviewed };
}

function visibleResponse(businessId: string, role: string, userId: string): Prisma.InspectionResponseWhereInput {
  const site = role === "SUPERVISOR"
    ? { businessId, supervisorId: userId }
    : { businessId };
  const inspection = role === "SUPERVISOR"
    ? { supervisorId: userId, site }
    : { site };
  return { item: { inspection } };
}

function optional(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > max) return "invalid";
  return trimmed;
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
