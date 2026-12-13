import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const catalogueRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UpdatedSupplyItem =
  | { outcome: "updated"; itemId: string }
  | { error: "session" | "forbidden" | "missing" | "item" | "code" | "subscription" | "business" };

/**
 * Edit, activate, or deactivate a catalogue item. The row stays so request history can keep it.
 */
export async function updateSupplyItem(input: {
  sessionId: unknown;
  membershipId: unknown;
  itemId: unknown;
  itemName: unknown;
  unitOfMeasure: unknown;
  itemCode?: unknown;
  category?: unknown;
  description?: unknown;
  isActive: unknown;
  now?: Date;
}): Promise<UpdatedSupplyItem> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, catalogueRoles);
  if ("error" in opened) return opened;
  if (typeof input.itemId !== "string" || !uuidPattern.test(input.itemId)) return { error: "missing" };
  const itemName = bounded(input.itemName, 160);
  const unitOfMeasure = bounded(input.unitOfMeasure, 40);
  if (itemName === null || unitOfMeasure === null || typeof input.isActive !== "boolean") return { error: "item" };
  const itemCode = optional(input.itemCode, 60);
  const category = optional(input.category, 80);
  const description = optional(input.description, 4000);
  if (itemCode === "invalid" || category === "invalid" || description === "invalid") return { error: "item" };
  const itemId = input.itemId;
  const isActive = input.isActive;
  let blocked: UpdatedSupplyItem | null = null;
  let updatedId: string | null;
  try {
    updatedId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) {
        blocked = { error: gate };
        return null;
      }
      const current = await tx.supplyItem.findFirst({
        where: { id: itemId, businessId: opened.businessId },
        select: { id: true, itemName: true, itemCode: true, category: true, unitOfMeasure: true, description: true, isActive: true },
      });
      if (current === null) {
        blocked = { error: "missing" };
        return null;
      }
      await tx.supplyItem.update({
        where: { id: current.id },
        data: { itemName, unitOfMeasure, itemCode, category, description, isActive },
      });
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "SupplyItem",
        entityId: current.id,
        action: "SUPPLY_ITEM_UPDATED",
        beforeData: current,
        afterData: { itemName, itemCode, category, unitOfMeasure, description, isActive },
      });
      return current.id;
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) return { error: "code" };
    throw error;
  }
  if (updatedId === null) return blocked ?? { error: "missing" };
  return { outcome: "updated", itemId: updatedId };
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
