import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { approvedSelect, mapApproved, type ApprovedSupplyRequest } from "./list-approved-supply-requests.js";
import { displayStatus, type StaffInvitation } from "./list-staff-invitations.js";
import { openInviteMembership } from "./open-invite-membership.js";

const receptionistRoles = ["RECEPTIONIST"] as const;

export type ReceptionistActivity = {
  id: string;
  title: string;
  detail: string;
  at: string;
  section: "supplies" | "catalogue" | "employees" | "messages";
};

export type ReceptionistDashboard =
  | {
      outcome: "listed";
      approvedToday: number;
      activeItems: number;
      pendingInvitations: number;
      unreadNotifications: number;
      unreadMessages: number;
      approvedRequests: ApprovedSupplyRequest[];
      catalogue: Array<{
        id: string;
        itemName: string;
        category: string | null;
        unitOfMeasure: string;
        isActive: boolean;
      }>;
      invitations: StaffInvitation[];
      activity: ReceptionistActivity[];
    }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/** Receptionist home counts and previews. Unapproved supply requests stay hidden. */
export async function listReceptionistDashboard(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ReceptionistDashboard> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, receptionistRoles);
  if ("error" in opened) return opened;
  let blocked: ReceptionistDashboard | null = null;
  const listed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if ("error" in gate) {
      blocked = { error: gate.error };
      return null;
    }
    const day = zonedDayRange(gate.timezone, now);
    const [approvedToday, activeItems, pendingRows, unreadNotifications, conversations, approvedRows, catalogueRows, invitationRows, catalogueUpdates] =
      await Promise.all([
        tx.supplyRequest.count({
          where: { businessId: opened.businessId, status: "APPROVED", approvedAt: { gte: day.start, lt: day.end } },
        }),
        tx.supplyItem.count({ where: { businessId: opened.businessId, isActive: true } }),
        tx.invitation.count({
          where: {
            businessId: opened.businessId,
            invitedRole: { in: ["CLEANER", "SUPERVISOR"] },
            status: "PENDING",
            expiresAt: { gt: now },
          },
        }),
        tx.notification.count({
          where: {
            businessId: opened.businessId,
            recipientUserId: opened.userId,
            readAt: null,
            ...(gate.notificationCentre ? {} : { notificationType: { classification: "REQUIRED" } }),
          },
        }),
        tx.conversation.findMany({
          where: { businessId: opened.businessId, participants: { some: { userId: opened.userId } } },
          select: {
            id: true,
            lastMessageAt: true,
            participants: { select: { userId: true, user: { select: { name: true } } } },
            messages: {
              where: { senderUserId: { not: opened.userId }, seenAt: null, deletedAt: null },
              select: { id: true },
            },
          },
          orderBy: { lastMessageAt: "desc" },
          take: 8,
        }),
        tx.supplyRequest.findMany({
          where: { businessId: opened.businessId, status: "APPROVED" },
          orderBy: { approvedAt: "desc" },
          take: 3,
          select: approvedSelect,
        }),
        tx.supplyItem.findMany({
          where: { businessId: opened.businessId },
          orderBy: [{ isActive: "desc" }, { itemName: "asc" }],
          take: 3,
          select: { id: true, itemName: true, category: true, unitOfMeasure: true, isActive: true },
        }),
        tx.invitation.findMany({
          where: { businessId: opened.businessId, invitedRole: { in: ["CLEANER", "SUPERVISOR"] } },
          orderBy: { createdAt: "desc" },
          take: 3,
          select: {
            id: true,
            invitedEmail: true,
            invitedRole: true,
            status: true,
            createdAt: true,
            expiresAt: true,
            acceptedAt: true,
          },
        }),
        tx.supplyItem.findMany({
          where: { businessId: opened.businessId },
          orderBy: { updatedAt: "desc" },
          take: 5,
          select: { id: true, itemName: true, updatedAt: true, createdAt: true },
        }),
      ]);

    const invitations = invitationRows.map((row) => ({
      id: row.id,
      email: row.invitedEmail,
      role: row.invitedRole === "SUPERVISOR" ? "Supervisor" as const : "Cleaner" as const,
      status: displayStatus(row.status, row.expiresAt, now),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
    }));
    const unreadMessages = conversations.filter((conversation) => conversation.messages.length > 0).length;
    const activity: ReceptionistActivity[] = [];
    for (const request of approvedRows) {
      activity.push({
        id: `supply-${request.id}`,
        title: "Supply request approved",
        detail: request.site.siteName,
        at: request.approvedAt?.toISOString() ?? request.submittedAt.toISOString(),
        section: "supplies",
      });
    }
    for (const invitation of invitations) {
      activity.push({
        id: `invite-${invitation.id}`,
        title: invitation.status === "ACCEPTED" ? "Staff invitation accepted" : "Staff invitation sent",
        detail: `${invitation.email} · ${invitation.role}`,
        at: invitation.acceptedAt ?? invitation.createdAt,
        section: "employees",
      });
    }
    for (const conversation of conversations) {
      if (conversation.lastMessageAt === null) continue;
      const names = conversation.participants
        .filter((participant) => participant.userId !== opened.userId)
        .map((participant) => participant.user.name)
        .join(" · ");
      activity.push({
        id: `message-${conversation.id}`,
        title: names === "" ? "New message" : `New message from ${names}`,
        detail: "Conversation",
        at: conversation.lastMessageAt.toISOString(),
        section: "messages",
      });
    }
    for (const item of catalogueUpdates) {
      activity.push({
        id: `item-${item.id}`,
        title: item.createdAt.getTime() === item.updatedAt.getTime() ? "Supply catalogue item added" : "Supply catalogue item updated",
        detail: item.itemName,
        at: item.updatedAt.toISOString(),
        section: "catalogue",
      });
    }
    activity.sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime());

    return {
      approvedToday,
      activeItems,
      pendingInvitations: pendingRows,
      unreadNotifications,
      unreadMessages,
      approvedRequests: approvedRows.map(mapApproved),
      catalogue: catalogueRows,
      invitations,
      activity: activity.slice(0, 5),
    };
  });
  if (listed === null) return blocked ?? { error: "forbidden" };
  return { outcome: "listed", ...listed };
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<
  | { error: "business" | "subscription" }
  | { timezone: string; notificationCentre: boolean }
> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { status: true, timezone: true },
  });
  if (business === null || business.status !== "ACTIVE") return { error: "business" };
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false, notificationCentre: false }
    : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return { error: "subscription" };
  return { timezone: business.timezone, notificationCentre: entitlement.notificationCentre };
}

function zonedDayRange(timeZone: string, now: Date): { start: Date; end: Date } {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const start = zonedMidnight(day, timeZone);
  const next = new Date(start.getTime() + 36 * 60 * 60 * 1000);
  const nextDay = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(next);
  return { start, end: zonedMidnight(nextDay, timeZone) };
}

function zonedMidnight(day: string, timeZone: string): Date {
  const utcGuess = new Date(`${day}T00:00:00.000Z`);
  const shown = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(utcGuess);
  const hour = Number(shown.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(shown.find((part) => part.type === "minute")?.value ?? "0");
  return new Date(utcGuess.getTime() - ((hour * 60 + minute) * 60 * 1000));
}
