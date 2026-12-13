import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type SupplyCatalogue =
  | {
      outcome: "listed";
      items: Array<{
        id: string;
        itemName: string;
        itemCode: string | null;
        category: string | null;
        unitOfMeasure: string;
        description: string | null;
      }>;
    }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/**
 * Active catalogue items for the signed-in business. This is not a stock count.
 */
export async function listSupplyItems(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<SupplyCatalogue> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  let blocked: SupplyCatalogue | null = null;
  const items = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.supplyItem.findMany({
      where: { businessId: opened.businessId, isActive: true },
      orderBy: [{ itemName: "asc" }, { id: "asc" }],
      select: {
        id: true,
        itemName: true,
        itemCode: true,
        category: true,
        unitOfMeasure: true,
        description: true,
      },
    });
  });
  if (items === null) return blocked ?? { error: "forbidden" };
  return { outcome: "listed", items };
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
