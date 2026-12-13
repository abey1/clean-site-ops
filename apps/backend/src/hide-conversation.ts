import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type HiddenConversation =
  | { outcome: "hidden"; conversationId: string }
  | { error: "session" | "forbidden" | "conversation" | "subscription" | "business" };

/** Hide earlier history for this participant only. A later message brings the conversation back. */
export async function hideConversation(input: {
  sessionId: unknown;
  membershipId: unknown;
  conversationId: unknown;
  now?: Date;
}): Promise<HiddenConversation> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffRoles);
  if ("error" in opened) return opened;
  if (typeof input.conversationId !== "string" || !uuidPattern.test(input.conversationId)) return { error: "conversation" };
  const conversationId = input.conversationId;
  let blocked: HiddenConversation | null = null;
  const hidden = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const updated = await tx.conversationParticipant.updateMany({
      where: { conversationId, userId: opened.userId, conversation: { businessId: opened.businessId } },
      data: { historyHiddenAt: now },
    });
    if (updated.count === 0) {
      blocked = { error: "conversation" };
      return null;
    }
    return conversationId;
  });
  if (hidden === null) return blocked ?? { error: "conversation" };
  return { outcome: "hidden", conversationId: hidden };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
