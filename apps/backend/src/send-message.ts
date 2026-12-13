import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { publishCommittedMessage } from "./message-delivery.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const textLimit = 4000;

export type OpenConversation = { conversationId: string; colleagueName: string };

export type ListedOpenConversations =
  | { outcome: "listed"; conversations: OpenConversation[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type SentMessage =
  | { outcome: "sent"; messageId: string; conversationId: string }
  | { error: "session" | "forbidden" | "conversation" | "text" | "subscription" | "business" };

export async function listOpenConversations(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedOpenConversations> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  let blocked: ListedOpenConversations | null = null;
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
        lastMessageAt: true,
        participants: { select: { userId: true, user: { select: { name: true } } } },
      },
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
    });
    return rows.map((row) => ({
      conversationId: row.id,
      colleagueName: row.participants
        .filter((participant) => participant.userId !== opened.userId)
        .map((participant) => participant.user.name)
        .sort((left, right) => left.localeCompare(right))
        .join(" · ") || "Conversation",
    }));
  });
  if (conversations === null) return blocked ?? { error: "business" };
  return { outcome: "listed", conversations };
}

/**
 * Save the message, the conversation summary, the audit row, and the outbox row together.
 * Delivery happens after this transaction commits.
 */
export async function sendMessage(input: {
  sessionId: unknown;
  membershipId: unknown;
  conversationId: unknown;
  messageText: unknown;
  now?: Date;
}): Promise<SentMessage> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  if (typeof input.conversationId !== "string" || !uuidPattern.test(input.conversationId)) return { error: "conversation" };
  const messageText = requiredText(input.messageText);
  if (messageText === null) return { error: "text" };
  const conversationId = input.conversationId;
  let blocked: SentMessage | null = null;
  const sent = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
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
    const message = await tx.message.create({
      data: { conversationId, senderUserId: opened.userId, messageText },
      select: { id: true },
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: now, hasUnseenMessage: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Message",
      entityId: message.id,
      action: "MESSAGE_SENT",
      afterData: { conversationId },
    });
    await enqueueOutboxEvent(tx, {
      businessId: opened.businessId,
      eventType: "MESSAGE_SENT",
      entityType: "Message",
      entityId: message.id,
      deduplicationKey: `message-sent:${message.id}`,
      payload: { conversationId },
    });
    const recipients = await tx.conversationParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    return {
      messageId: message.id,
      conversationId,
      messageText,
      senderUserId: opened.userId,
      recipientUserIds: recipients.map((recipient) => recipient.userId),
    };
  });
  if (sent === null) return blocked ?? { error: "conversation" };
  publishCommittedMessage(sent);
  return { outcome: "sent", messageId: sent.messageId, conversationId: sent.conversationId };
}

function requiredText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > textLimit) return null;
  return trimmed;
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
