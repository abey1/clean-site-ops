import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const queryLimit = 200;

export type MessageMatch = {
  conversationId: string;
  messageId: string;
  messageText: string;
  colleagueName: string;
};

export type SearchedMessages =
  | { outcome: "listed"; matches: MessageMatch[] }
  | { error: "session" | "forbidden" | "text" | "subscription" | "business" };

/** Search message text this person is allowed to see. Names and deleted text are excluded. */
export async function searchMessages(input: {
  sessionId: unknown;
  membershipId: unknown;
  query: unknown;
  now?: Date;
}): Promise<SearchedMessages> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  const query = requiredQuery(input.query);
  if (query === null) return { error: "text" };
  let blocked: SearchedMessages | null = null;
  const matches = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.message.findMany({
      where: {
        deletedAt: null,
        messageText: { contains: query, mode: "insensitive" },
        conversation: { businessId: opened.businessId, participants: { some: { userId: opened.userId } } },
      },
      select: {
        id: true,
        messageText: true,
        createdAt: true,
        conversationId: true,
        conversation: {
          select: { participants: { select: { userId: true, historyHiddenAt: true, user: { select: { name: true } } } } },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.flatMap((row) => {
      const mine = row.conversation.participants.find((participant) => participant.userId === opened.userId);
      const hiddenAt = mine?.historyHiddenAt ?? null;
      if (row.messageText === null || (hiddenAt !== null && row.createdAt <= hiddenAt)) return [];
      const colleagueName = row.conversation.participants
        .filter((participant) => participant.userId !== opened.userId)
        .map((participant) => participant.user.name)
        .sort((left, right) => left.localeCompare(right))
        .join(" · ");
      return [{ conversationId: row.conversationId, messageId: row.id, messageText: row.messageText, colleagueName }];
    });
  });
  if (matches === null) return blocked ?? { error: "business" };
  return { outcome: "listed", matches };
}

function requiredQuery(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > queryLimit) return null;
  return trimmed;
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
