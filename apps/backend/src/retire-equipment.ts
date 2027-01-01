import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const equipmentRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RetiredEquipment =
  | { outcome: "retired"; equipmentId: string }
  | { error: "session" | "forbidden" | "missing" | "retired" | "subscription" | "business" };

/**
 * Mark equipment retired. The equipment row and its fault history stay.
 */
export async function retireEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  equipmentId: unknown;
  now?: Date;
}): Promise<RetiredEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, equipmentRoles);
  if ("error" in opened) return opened;
  if (typeof input.equipmentId !== "string" || !uuidPattern.test(input.equipmentId)) return { error: "missing" };
  const equipmentId = input.equipmentId;
  let blocked: RetiredEquipment | null = null;
  const retired = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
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
      select: { id: true, conditionStatus: true, qrLabel: { select: { id: true, tokenHash: true } } },
    });
    if (current === null || current.qrLabel === null) {
      blocked = { error: "missing" };
      return null;
    }
    if (current.conditionStatus === "RETIRED") {
      blocked = { error: "retired" };
      return null;
    }
    const faultCount = await tx.equipmentFault.count({ where: { equipmentId: current.id } });
    await tx.equipment.update({
      where: { id: current.id },
      data: { conditionStatus: "RETIRED" },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Equipment",
      entityId: current.id,
      action: "EQUIPMENT_RETIRED",
      beforeData: { conditionStatus: current.conditionStatus, faultCount },
      afterData: { conditionStatus: "RETIRED", faultCount },
    });
    return { equipmentId: current.id, tokenHash: current.qrLabel.tokenHash };
  });
  if (retired === null) return blocked ?? { error: "missing" };
  return { outcome: "retired", equipmentId: retired.equipmentId };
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
