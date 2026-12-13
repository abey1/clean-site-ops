import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReadNotification =
  | { outcome: "read"; notificationId: string }
  | { error: "session" | "forbidden" | "notification" | "centre" | "subscription" | "business" };

/** The recipient sets readAt on their own notification in the centre. */
export async function markNotificationRead(input: {
  sessionId: unknown;
  membershipId: unknown;
  notificationId: unknown;
  now?: Date;
}): Promise<ReadNotification> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  if (typeof input.notificationId !== "string" || !uuidPattern.test(input.notificationId)) return { error: "notification" };
  const notificationId = input.notificationId;
  let blocked: ReadNotification | null = null;
  const read = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== "ready") {
      blocked = { error: gate };
      return null;
    }
    const updated = await tx.notification.updateMany({
      where: { id: notificationId, businessId: opened.businessId, recipientUserId: opened.userId, readAt: null },
      data: { readAt: now },
    });
    if (updated.count === 1) return notificationId;
    const existing = await tx.notification.findFirst({
      where: { id: notificationId, businessId: opened.businessId, recipientUserId: opened.userId },
      select: { readAt: true },
    });
    if (existing?.readAt != null) return notificationId;
    blocked = { error: "notification" };
    return null;
  });
  if (read === null) return blocked ?? { error: "notification" };
  return { outcome: "read", notificationId: read };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | "centre" | "ready"> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false, notificationCentre: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return entitlement.notificationCentre ? "ready" : "centre";
}
