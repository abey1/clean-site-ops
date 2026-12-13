import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenedMessages =
  | { outcome: "opened"; conversationId: string; marked: number }
  | { error: "session" | "forbidden" | "conversation" | "subscription" | "business" };

/**
 * Opening a conversation marks unseen messages from the other person as seen.
 * The reader's own messages stay unmarked.
 */
export async function markConversationRead(input: {
  sessionId: unknown;
  membershipId: unknown;
  conversationId: unknown;
  now?: Date;
}): Promise<OpenedMessages> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  if (typeof input.conversationId !== "string" || !uuidPattern.test(input.conversationId)) return { error: "conversation" };
  const conversationId = input.conversationId;
  let blocked: OpenedMessages | null = null;
  const result = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const participant = await tx.conversationParticipant.findFirst({
      where: { conversationId, userId: opened.userId, conversation: { businessId: opened.businessId } },
      select: { id: true },
    });
    if (participant === null) {
      blocked = { error: "conversation" };
      return null;
    }
    const unseen = await tx.message.findMany({
      where: { conversationId, senderUserId: { not: opened.userId }, seenAt: null },
      select: { id: true },
    });
    for (const message of unseen) {
      await tx.message.update({ where: { id: message.id }, data: { seenAt: now } });
      await tx.messageRead.create({ data: { messageId: message.id, userId: opened.userId, seenAt: now } });
    }
    const stillUnseen = await tx.message.count({
      where: { conversationId, senderUserId: { not: opened.userId }, seenAt: null },
    });
    if (stillUnseen === 0) {
      await tx.conversation.update({ where: { id: conversationId }, data: { hasUnseenMessage: false } });
    }
    return unseen.length;
  });
  if (result === null) return blocked ?? { error: "conversation" };
  return { outcome: "opened", conversationId, marked: result };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
