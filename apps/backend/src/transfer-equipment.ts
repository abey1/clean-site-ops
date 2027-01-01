import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const equipmentRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TransferredEquipment =
  | { outcome: "transferred"; equipmentId: string; siteId: string; labelId: string }
  | { error: "session" | "forbidden" | "missing" | "site" | "subscription" | "business" };

/**
 * Move equipment to another active site in the same business.
 * The permanent QR label stays on the same row. Fault rows stay and follow the equipment.
 */
export async function transferEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  equipmentId: unknown;
  siteId: unknown;
  now?: Date;
}): Promise<TransferredEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, equipmentRoles);
  if ("error" in opened) return opened;
  if (typeof input.equipmentId !== "string" || !uuidPattern.test(input.equipmentId)) return { error: "missing" };
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) return { error: "site" };
  const equipmentId = input.equipmentId;
  const siteId = input.siteId;
  let blocked: TransferredEquipment | null = null;
  const moved = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.equipment.findFirst({
      where: {
        id: equipmentId,
        businessId: opened.businessId,
        ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
      },
      select: { id: true, siteId: true, qrLabel: { select: { id: true, tokenHash: true } } },
    });
    if (current === null || current.qrLabel === null) {
      blocked = { error: "missing" };
      return null;
    }
    if (current.siteId === siteId) {
      blocked = { error: "site" };
      return null;
    }
    const destination = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId, status: "ACTIVE" },
      select: { id: true },
    });
    if (destination === null) {
      blocked = { error: "site" };
      return null;
    }
    const tokenHash = current.qrLabel.tokenHash;
    const labelId = current.qrLabel.id;
    await tx.$executeRaw`SET CONSTRAINTS "EquipmentFault_equipmentId_siteId_fkey" DEFERRED`;
    await tx.equipment.update({
      where: { id: current.id },
      data: { siteId: destination.id },
    });
    await tx.equipmentFault.updateMany({
      where: { equipmentId: current.id },
      data: { siteId: destination.id },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Equipment",
      entityId: current.id,
      action: "EQUIPMENT_TRANSFERRED",
      beforeData: { siteId: current.siteId, tokenHash },
      afterData: { siteId: destination.id, tokenHash },
    });
    return { equipmentId: current.id, siteId: destination.id, labelId };
  });
  if (moved === null) return blocked ?? { error: "missing" };
  return { outcome: "transferred", equipmentId: moved.equipmentId, siteId: moved.siteId, labelId: moved.labelId };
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
