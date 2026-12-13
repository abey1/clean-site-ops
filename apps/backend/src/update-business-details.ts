import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER"] as const;

export type UpdatedBusinessDetails =
  | { outcome: "updated" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "details" };

/** The owner changes contact and address. The previous and new values are audited. */
export async function updateBusinessDetails(input: {
  sessionId: unknown;
  membershipId: unknown;
  businessEmail: unknown;
  businessPhone: unknown;
  addressLine1: unknown;
  addressLine2: unknown;
  suburb: unknown;
  state: unknown;
  postcode: unknown;
  country: unknown;
  now?: Date;
}): Promise<UpdatedBusinessDetails> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), ownerRoles);
  if ("error" in opened) return opened;
  const businessEmail = emailAddress(input.businessEmail);
  const businessPhone = optionalText(input.businessPhone, 30);
  const addressLine1 = optionalText(input.addressLine1, 200);
  const addressLine2 = optionalText(input.addressLine2, 200);
  const suburb = optionalText(input.suburb, 100);
  const state = optionalText(input.state, 100);
  const postcode = optionalText(input.postcode, 20);
  const country = optionalText(input.country, 100);
  if (
    businessEmail === null ||
    businessPhone === "invalid" ||
    addressLine1 === "invalid" ||
    addressLine2 === "invalid" ||
    suburb === "invalid" ||
    state === "invalid" ||
    postcode === "invalid" ||
    country === "invalid"
  ) {
    return { error: "details" };
  }
  const next = { businessEmail, businessPhone, addressLine1, addressLine2, suburb, state, postcode, country };
  let blocked: UpdatedBusinessDetails | null = null;
  const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return false;
    }
    const current = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: {
        businessEmail: true,
        businessPhone: true,
        addressLine1: true,
        addressLine2: true,
        suburb: true,
        state: true,
        postcode: true,
        country: true,
      },
    });
    if (current === null) {
      blocked = { error: "business" };
      return false;
    }
    await tx.business.update({ where: { id: opened.businessId }, data: next });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Business",
      entityId: opened.businessId,
      action: "BUSINESS_UPDATED",
      beforeData: jsonSnapshot(current),
      afterData: jsonSnapshot(next),
    });
    return true;
  });
  if (!updated) return blocked ?? { error: "business" };
  return { outcome: "updated" };
}

function jsonSnapshot(value: Record<string, string | null>): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return null;
}

function optionalText(value: unknown, limit: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > limit) return "invalid";
  return trimmed;
}

function emailAddress(value: unknown): string | null {
  const email = optionalText(value, 254);
  if (email === null || email === "invalid" || !email.includes("@") || email.includes(" ")) return null;
  return email;
}
