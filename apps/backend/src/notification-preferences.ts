import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { notificationCatalogue } from "./notification-catalogue.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const catalogueOrder = new Map<string, number>(notificationCatalogue.map((type, index) => [type.code, index]));

export type ListedPreference = {
  code: string;
  name: string;
  classification: "OPTIONAL" | "REQUIRED";
  inAppEnabled: boolean;
  pushEnabled: boolean;
  emailEnabled: false;
};

export type ListedPreferences =
  | { outcome: "listed"; push: boolean; preferences: ListedPreference[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type UpdatedPreference =
  | { outcome: "updated"; code: string }
  | { error: "session" | "forbidden" | "subscription" | "business" | "preference" | "type" | "required" | "push" | "email" };

/** Preferences belong to one person and one business. Email is never offered. */
export async function listNotificationPreferences(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedPreferences> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  let blocked: ListedPreferences | null = null;
  const listed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate === "business" || gate === "subscription") {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.notificationPreference.findMany({
      where: { userId: opened.userId, businessId: opened.businessId, notificationType: { isActive: true } },
      select: {
        inAppEnabled: true,
        pushEnabled: true,
        emailEnabled: true,
        notificationType: { select: { code: true, name: true, classification: true } },
      },
    });
    return {
      push: gate.push,
      preferences: rows
        .filter((row) => catalogueOrder.has(row.notificationType.code))
        .sort((left, right) => (catalogueOrder.get(left.notificationType.code) ?? 0) - (catalogueOrder.get(right.notificationType.code) ?? 0))
        .map((row) => ({
          code: row.notificationType.code,
          name: row.notificationType.name,
          classification: row.notificationType.classification,
          inAppEnabled: row.notificationType.classification === "REQUIRED" ? true : row.inAppEnabled,
          pushEnabled: gate.push ? row.pushEnabled : false,
          emailEnabled: false as const,
        })),
    };
  });
  if (listed === null) return blocked ?? { error: "business" };
  return { outcome: "listed", push: listed.push, preferences: listed.preferences };
}

/** Optional in-app choices can change. Required alerts stay on. Push follows the Professional plan. */
export async function updateNotificationPreference(input: {
  sessionId: unknown;
  membershipId: unknown;
  code: unknown;
  inAppEnabled: unknown;
  pushEnabled: unknown;
  emailEnabled?: unknown;
  now?: Date;
}): Promise<UpdatedPreference> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  if (typeof input.code !== "string" || !catalogueOrder.has(input.code)) return { error: "type" };
  if (typeof input.inAppEnabled !== "boolean" || typeof input.pushEnabled !== "boolean") return { error: "preference" };
  if (input.emailEnabled !== undefined && input.emailEnabled !== false) return { error: "email" };
  const code = input.code;
  const inAppEnabled = input.inAppEnabled;
  const pushEnabled = input.pushEnabled;
  let blocked: UpdatedPreference | null = null;
  const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate === "business" || gate === "subscription") {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.notificationPreference.findFirst({
      where: { userId: opened.userId, businessId: opened.businessId, notificationType: { code, isActive: true } },
      select: { id: true, notificationType: { select: { classification: true } } },
    });
    if (current === null) {
      blocked = { error: "type" };
      return null;
    }
    if (current.notificationType.classification === "REQUIRED" && !inAppEnabled) {
      blocked = { error: "required" };
      return null;
    }
    if (pushEnabled && !gate.push) {
      blocked = { error: "push" };
      return null;
    }
    const saved = await tx.notificationPreference.updateMany({
      where: { id: current.id, userId: opened.userId, businessId: opened.businessId },
      data: {
        inAppEnabled: current.notificationType.classification === "REQUIRED" ? true : inAppEnabled,
        pushEnabled: gate.push ? pushEnabled : false,
        emailEnabled: false,
      },
    });
    return saved.count === 1 ? code : null;
  });
  if (updated === null) return blocked ?? { error: "type" };
  return { outcome: "updated", code: updated };
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | { push: boolean }> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null
    ? { operationalAccess: false, push: false }
    : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return { push: entitlement.push };
}
