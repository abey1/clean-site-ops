import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type ReadVisibleNotifications =
  | { outcome: "read"; marked: number }
  | { error: "session" | "forbidden" | "centre" | "subscription" | "business" };

/** Set readAt on the recipient's visible unread notifications. Already-read rows stay as they are. */
export async function markVisibleNotificationsRead(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ReadVisibleNotifications> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  let blocked: ReadVisibleNotifications | null = null;
  const marked = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== "ready") {
      blocked = { error: gate };
      return null;
    }
    const updated = await tx.notification.updateMany({
      where: { businessId: opened.businessId, recipientUserId: opened.userId, readAt: null },
      data: { readAt: now },
    });
    return updated.count;
  });
  if (marked === null) return blocked ?? { error: "business" };
  return { outcome: "read", marked };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | "centre" | "ready"> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false, notificationCentre: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return entitlement.notificationCentre ? "ready" : "centre";
}
