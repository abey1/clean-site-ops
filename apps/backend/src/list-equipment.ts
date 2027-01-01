import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const equipmentRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

export type EquipmentRecord = {
  id: string;
  siteId: string;
  siteName: string;
  equipmentName: string;
  assetTag: string | null;
  serialNumber: string | null;
  brand: string | null;
  model: string | null;
  notes: string | null;
  conditionStatus: "GOOD" | "NEEDS_ATTENTION" | "OUT_OF_SERVICE" | "RETIRED";
  labelId: string;
};

export type ListedEquipment =
  | { outcome: "listed"; equipment: EquipmentRecord[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/**
 * The owner sees equipment for every site in the business.
 * An assigned supervisor sees equipment for their sites only.
 * The permanent QR identity is the label row. The raw token is not returned.
 */
export async function listEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, equipmentRoles);
  if ("error" in opened) return opened;
  let blocked: ListedEquipment | null = null;
  const rows = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.equipment.findMany({
      where: opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST"
        ? { businessId: opened.businessId }
        : { businessId: opened.businessId, site: { supervisorId: opened.userId } },
      orderBy: [{ equipmentName: "asc" }, { id: "asc" }],
      select: {
        id: true,
        siteId: true,
        equipmentName: true,
        assetTag: true,
        serialNumber: true,
        brand: true,
        model: true,
        notes: true,
        conditionStatus: true,
        site: { select: { siteName: true } },
        qrLabel: { select: { id: true } },
      },
    });
  });
  if (rows === null) return blocked ?? { error: "business" };
  return {
    outcome: "listed",
    equipment: rows.flatMap((row) => {
      if (row.qrLabel === null) return [];
      return [{
        id: row.id,
        siteId: row.siteId,
        siteName: row.site.siteName,
        equipmentName: row.equipmentName,
        assetTag: row.assetTag,
        serialNumber: row.serialNumber,
        brand: row.brand,
        model: row.model,
        notes: row.notes,
        conditionStatus: row.conditionStatus,
        labelId: row.qrLabel.id,
      }];
    }),
  };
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
