import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { createAccountToken, hashAccountToken } from "./account-token.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const equipmentRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyVersion = 1;

export type RegisteredEquipment =
  | { outcome: "registered"; equipmentId: string; token: string }
  | { error: "session" | "forbidden" | "site" | "equipment" | "subscription" | "business" };

/**
 * Create one piece of equipment and its one permanent QR label.
 * The raw token is returned once. The asset tag is optional.
 */
export async function registerEquipment(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  equipmentName: unknown;
  assetTag?: unknown;
  serialNumber?: unknown;
  brand?: unknown;
  model?: unknown;
  notes?: unknown;
  now?: Date;
}): Promise<RegisteredEquipment> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, equipmentRoles);
  if ("error" in opened) return opened;
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) return { error: "site" };
  const siteId = input.siteId;
  const equipmentName = bounded(input.equipmentName, 160);
  if (equipmentName === null) return { error: "equipment" };
  const assetTag = optional(input.assetTag, 60);
  const serialNumber = optional(input.serialNumber, 120);
  const brand = optional(input.brand, 120);
  const modelName = optional(input.model, 120);
  const notes = optional(input.notes, 4000);
  if (assetTag === "invalid" || serialNumber === "invalid" || brand === "invalid" || modelName === "invalid" || notes === "invalid") {
    return { error: "equipment" };
  }
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  let blocked: RegisteredEquipment | null = null;
  let equipmentId: string | null;
  try {
    equipmentId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const site = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId, status: "ACTIVE" },
      select: { id: true, supervisorId: true },
    });
    if (site === null || (opened.role === "SUPERVISOR" && site.supervisorId !== opened.userId)) {
      blocked = { error: "site" };
      return null;
    }
    const created = await tx.equipment.create({
      data: {
        businessId: opened.businessId,
        siteId: site.id,
        equipmentName,
        assetTag,
        serialNumber,
        brand,
        model: modelName,
        notes,
        conditionStatus: "GOOD",
        createdByUserId: opened.userId,
        qrLabel: {
          create: { tokenHash, keyVersion },
        },
      },
      select: { id: true, qrLabel: { select: { id: true } } },
    });
    if (created.qrLabel === null) {
      throw new Error("Equipment was created without its QR label.");
    }
    return created.id;
  });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) return { error: "equipment" };
    throw error;
  }
  if (equipmentId === null) return blocked ?? { error: "site" };
  return { outcome: "registered", equipmentId, token };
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
