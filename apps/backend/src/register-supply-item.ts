import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const catalogueRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

export type RegisteredSupplyItem =
  | { outcome: "registered"; itemId: string }
  | { error: "session" | "forbidden" | "item" | "code" | "subscription" | "business" };

/**
 * Add one business-wide catalogue item. Supervisors and cleaners cannot create it.
 */
export async function registerSupplyItem(input: {
  sessionId: unknown;
  membershipId: unknown;
  itemName: unknown;
  unitOfMeasure: unknown;
  itemCode?: unknown;
  category?: unknown;
  description?: unknown;
  now?: Date;
}): Promise<RegisteredSupplyItem> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, catalogueRoles);
  if ("error" in opened) return opened;
  const itemName = bounded(input.itemName, 160);
  const unitOfMeasure = bounded(input.unitOfMeasure, 40);
  if (itemName === null || unitOfMeasure === null) return { error: "item" };
  const itemCode = optional(input.itemCode, 60);
  const category = optional(input.category, 80);
  const description = optional(input.description, 4000);
  if (itemCode === "invalid" || category === "invalid" || description === "invalid") return { error: "item" };
  let blocked: RegisteredSupplyItem | null = null;
  let itemId: string | null;
  try {
    itemId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) {
        blocked = { error: gate };
        return null;
      }
      const created = await tx.supplyItem.create({
        data: {
          businessId: opened.businessId,
          itemName,
          unitOfMeasure,
          itemCode,
          category,
          description,
          isActive: true,
        },
        select: { id: true },
      });
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "SupplyItem",
        entityId: created.id,
        action: "SUPPLY_ITEM_CREATED",
        afterData: { itemName, itemCode, category, unitOfMeasure, isActive: true },
      });
      return created.id;
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) return { error: "code" };
    throw error;
  }
  if (itemId === null) return blocked ?? { error: "item" };
  return { outcome: "registered", itemId };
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
