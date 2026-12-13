import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type ListedNotification = {
  notificationId: string;
  code: string;
  title: string;
  message: string;
  read: boolean;
};

export type ListedNotifications =
  | { outcome: "listed"; centre: boolean; notifications: ListedNotification[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/** Business and Professional see the centre. Basic sees only required alerts. */
export async function listNotifications(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedNotifications> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  let blocked: ListedNotifications | null = null;
  const listed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate === "business" || gate === "subscription") {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.notification.findMany({
      where: {
        businessId: opened.businessId,
        recipientUserId: opened.userId,
        ...(gate.notificationCentre ? {} : { notificationType: { classification: "REQUIRED" } }),
      },
      select: {
        id: true,
        title: true,
        message: true,
        readAt: true,
        notificationType: { select: { code: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return {
      centre: gate.notificationCentre,
      notifications: rows.map((row) => ({
        notificationId: row.id,
        code: row.notificationType.code,
        title: row.title,
        message: row.message,
        read: row.readAt !== null,
      })),
    };
  });
  if (listed === null) return blocked ?? { error: "business" };
  return { outcome: "listed", centre: listed.centre, notifications: listed.notifications };
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | { notificationCentre: boolean }> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false, notificationCentre: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return { notificationCentre: entitlement.notificationCentre };
}
