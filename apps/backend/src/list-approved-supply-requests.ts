import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const receptionistRoles = ["RECEPTIONIST"] as const;

export type ApprovedSupplyRequests =
  | {
      outcome: "listed";
      requests: Array<{
        id: string;
        siteName: string;
        requestedByName: string;
        approvedByName: string;
        approvedAt: string;
        lines: Array<{
          itemName: string;
          unitOfMeasure: string;
          requestedQuantity: string;
          approvedQuantity: string | null;
        }>;
      }>;
    }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/**
 * Every approved supply request in the business. Pending requests stay hidden.
 * There is no office filter.
 */
export async function listApprovedSupplyRequests(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ApprovedSupplyRequests> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, receptionistRoles);
  if ("error" in opened) return opened;
  let blocked: ApprovedSupplyRequests | null = null;
  const requests = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.supplyRequest.findMany({
      where: { businessId: opened.businessId, status: "APPROVED" },
      orderBy: { approvedAt: "desc" },
      select: {
        id: true,
        approvedAt: true,
        site: { select: { siteName: true } },
        requestedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        lines: {
          orderBy: { createdAt: "asc" },
          select: {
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
      siteName: row.site.siteName,
      requestedByName: row.requestedBy.name,
      approvedByName: row.approvedBy?.name ?? "",
      approvedAt: row.approvedAt?.toISOString() ?? "",
      lines: row.lines.map((line) => ({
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
