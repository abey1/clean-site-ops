import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const equipmentRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReprintedEquipment =
  | { outcome: "reprinted"; equipmentId: string; labelId: string; reprintedAt: string }
  | { error: "session" | "forbidden" | "missing" | "reason" | "subscription" | "business" };

/**
 * Record a reprint of the same permanent label.
 * The token hash and key version stay as they are. No replacement row is created.
 */
export async function reprintEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  equipmentId: unknown;
  reason: unknown;
  now?: Date;
}): Promise<ReprintedEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, equipmentRoles);
  if ("error" in opened) return opened;
  if (typeof input.equipmentId !== "string" || !uuidPattern.test(input.equipmentId)) return { error: "missing" };
  const equipmentId = input.equipmentId;
  const reason = bounded(input.reason, 500);
  if (reason === null) return { error: "reason" };
  let blocked: ReprintedEquipment | null = null;
  const reprinted = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.equipment.findFirst({
      where: { id: equipmentId, businessId: opened.businessId },
      select: {
        id: true,
        site: { select: { supervisorId: true } },
        qrLabel: { select: { id: true, tokenHash: true, keyVersion: true, printedAt: true } },
      },
    });
    if (
      current === null
      || current.qrLabel === null
      || (opened.role === "SUPERVISOR" && current.site.supervisorId !== opened.userId)
    ) {
      blocked = { error: "missing" };
      return null;
    }
    await tx.equipmentQRLabel.update({
      where: { id: current.qrLabel.id },
      data: {
        lastReprintedAt: now,
        ...(current.qrLabel.printedAt === null ? { printedAt: now } : {}),
      },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "EquipmentQRLabel",
      entityId: current.qrLabel.id,
      action: "EQUIPMENT_LABEL_REPRINTED",
      reason,
    });
    return { equipmentId: current.id, labelId: current.qrLabel.id, reprintedAt: now.toISOString() };
  });
  if (reprinted === null) return blocked ?? { error: "missing" };
  return { outcome: "reprinted", ...reprinted };
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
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
