import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const textLimit = 4000;

export type EditedMessage =
  | { outcome: "edited"; messageId: string }
  | { error: "session" | "forbidden" | "message" | "text" | "closed" | "subscription" | "business" };

/** Change the sender's text only while nobody has seen it and it has not been deleted. */
export async function editMessage(input: {
  sessionId: unknown;
  membershipId: unknown;
  messageId: unknown;
  messageText: unknown;
  now?: Date;
}): Promise<EditedMessage> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  if (typeof input.messageId !== "string" || !uuidPattern.test(input.messageId)) return { error: "message" };
  const messageText = requiredText(input.messageText);
  if (messageText === null) return { error: "text" };
  const messageId = input.messageId;
  let blocked: EditedMessage | null = null;
  const edited = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const updated = await tx.message.updateMany({
      where: {
        id: messageId,
        senderUserId: opened.userId,
        seenAt: null,
        deletedAt: null,
        conversation: { businessId: opened.businessId, participants: { some: { userId: opened.userId } } },
      },
      data: { messageText, editedAt: now },
    });
    if (updated.count === 0) {
      blocked = { error: "closed" };
      return null;
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Message",
      entityId: messageId,
      action: "MESSAGE_EDITED",
      afterData: { messageText },
    });
    return messageId;
  });
  if (edited === null) return blocked ?? { error: "closed" };
  return { outcome: "edited", messageId: edited };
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
