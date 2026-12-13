import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type VisibleMessage = {
  messageId: string;
  messageText: string;
  senderName: string;
  mine: boolean;
  canEdit: boolean;
  deleted: boolean;
};

export type VisibleConversation = {
  conversationId: string;
  colleagueName: string;
  hasUnseenMessage: boolean;
  messages: VisibleMessage[];
};

export type ListedMessageHistory =
  | { outcome: "listed"; conversations: VisibleConversation[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/** Read conversations this person can see. Messages at or before historyHiddenAt stay hidden. */
export async function listMessageHistory(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedMessageHistory> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  let blocked: ListedMessageHistory | null = null;
  const conversations = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.conversation.findMany({
      where: { businessId: opened.businessId, participants: { some: { userId: opened.userId } } },
      select: {
        id: true,
        hasUnseenMessage: true,
        lastMessageAt: true,
        participants: { select: { userId: true, historyHiddenAt: true, user: { select: { name: true } } } },
        messages: {
          select: { id: true, messageText: true, createdAt: true, seenAt: true, deletedAt: true, senderUserId: true, sender: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
    });
    return rows.flatMap((row) => {
      const mine = row.participants.find((participant) => participant.userId === opened.userId);
      const hiddenAt = mine?.historyHiddenAt ?? null;
      const messages = row.messages
        .filter((message) => hiddenAt === null || message.createdAt > hiddenAt)
        .map((message) => ({
          messageId: message.id,
          messageText: message.messageText ?? "",
          senderName: message.sender.name,
          mine: message.senderUserId === opened.userId,
          canEdit: message.senderUserId === opened.userId && message.seenAt === null && message.deletedAt === null,
          deleted: message.deletedAt !== null,
        }));
      if (hiddenAt !== null && messages.length === 0) return [];
      return [{
        conversationId: row.id,
        colleagueName: otherNames(row.participants, opened.userId),
        hasUnseenMessage: row.hasUnseenMessage,
        messages,
      }];
    });
  });
  if (conversations === null) return blocked ?? { error: "business" };
  return { outcome: "listed", conversations };
}

function otherNames(participants: Array<{ userId: string; user: { name: string } }>, userId: string): string {
  return participants
    .filter((participant) => participant.userId !== userId)
    .map((participant) => participant.user.name)
    .sort((left, right) => left.localeCompare(right))
    .join(" · ") || "Conversation";
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
