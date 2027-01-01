import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const historyRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

export type InspectionHistoryResponse = {
  responseText: string;
  decision: string | null;
};

export type InspectionHistoryItem = {
  itemLabel: string;
  outcome: string;
  status: string;
  issueNotes: string | null;
  responsibleCleanerId: string | null;
  responses: InspectionHistoryResponse[];
};

export type InspectionHistoryRecord = {
  inspectionId: string;
  siteName: string;
  status: string;
  submittedAt: string | null;
  items: InspectionHistoryItem[];
};

export type ListedInspectionHistory =
  | { outcome: "listed"; inspections: InspectionHistoryRecord[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/** Read saved inspections. This does not update inspection, item, or response rows. */
export async function listInspectionHistory(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedInspectionHistory> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, historyRoles);
  if ("error" in opened) return opened;
  let blocked: ListedInspectionHistory | null = null;
  const inspections = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.inspection.findMany({
      where: {
        status: { not: "IN_PROGRESS" },
        site: opened.role === "SUPERVISOR"
          ? { businessId: opened.businessId, supervisorId: opened.userId }
          : { businessId: opened.businessId },
      },
      select: {
        id: true,
        status: true,
        submittedAt: true,
        site: { select: { siteName: true } },
        itemResults: {
          select: {
            outcome: true,
            status: true,
            issueNotes: true,
            responsibleCleanerId: true,
            templateItem: { select: { itemLabel: true, sortOrder: true } },
            responses: {
              select: { responseText: true, decision: true, respondedAt: true },
              orderBy: { respondedAt: "asc" },
            },
          },
          orderBy: { templateItem: { sortOrder: "asc" } },
        },
      },
      orderBy: { submittedAt: "desc" },
    });
    return rows.map((row) => ({
      inspectionId: row.id,
      siteName: row.site.siteName,
      status: row.status,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      items: row.itemResults.map((item) => ({
        itemLabel: item.templateItem.itemLabel,
        outcome: item.outcome,
        status: item.status,
        issueNotes: item.issueNotes,
        responsibleCleanerId: item.responsibleCleanerId,
        responses: item.responses.map((response) => ({
          responseText: response.responseText,
          decision: response.decision,
        })),
      })),
    }));
  });
  if (inspections === null) return blocked ?? { error: "business" };
  return { outcome: "listed", inspections };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
