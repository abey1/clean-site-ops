import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const equipmentRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UpdatedEquipment =
  | { outcome: "updated"; equipmentId: string; labelId: string }
  | { error: "session" | "forbidden" | "equipment" | "missing" | "subscription" | "business" };

/**
 * Change the name, serial number, brand, model, and notes.
 * The permanent QR label is left as it is. A client token or label id is ignored.
 */
export async function updateEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  equipmentId: unknown;
  equipmentName: unknown;
  serialNumber?: unknown;
  brand?: unknown;
  model?: unknown;
  notes?: unknown;
  now?: Date;
}): Promise<UpdatedEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, equipmentRoles);
  if ("error" in opened) return opened;
  if (typeof input.equipmentId !== "string" || !uuidPattern.test(input.equipmentId)) return { error: "equipment" };
  const equipmentId = input.equipmentId;
  const equipmentName = bounded(input.equipmentName, 160);
  if (equipmentName === null) return { error: "equipment" };
  const serialNumber = optional(input.serialNumber, 120);
  const brand = optional(input.brand, 120);
  const modelName = optional(input.model, 120);
  const notes = optional(input.notes, 4000);
  if (serialNumber === "invalid" || brand === "invalid" || modelName === "invalid" || notes === "invalid") {
    return { error: "equipment" };
  }
  let blocked: UpdatedEquipment | null = null;
  const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.equipment.findFirst({
      where: { id: equipmentId, businessId: opened.businessId },
      select: {
        id: true,
        equipmentName: true,
        serialNumber: true,
        brand: true,
        model: true,
        notes: true,
        site: { select: { supervisorId: true } },
        qrLabel: { select: { id: true } },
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
    const after = { equipmentName, serialNumber, brand, model: modelName, notes };
    await tx.equipment.update({
      where: { id: current.id },
      data: after,
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Equipment",
      entityId: current.id,
      action: "EQUIPMENT_UPDATED",
      beforeData: {
        equipmentName: current.equipmentName,
        serialNumber: current.serialNumber,
        brand: current.brand,
        model: current.model,
        notes: current.notes,
      },
      afterData: after,
    });
    return { equipmentId: current.id, labelId: current.qrLabel.id };
  });
  if (updated === null) return blocked ?? { error: "missing" };
  return { outcome: "updated", equipmentId: updated.equipmentId, labelId: updated.labelId };
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
  return trimmed;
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
