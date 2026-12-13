import { createHash } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ConversationColleague = {
  userId: string;
  name: string;
  role: string;
};

export type ListedColleagues =
  | { outcome: "listed"; colleagues: ConversationColleague[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type OpenedConversation =
  | { outcome: "opened"; conversationId: string; created: boolean }
  | { error: "session" | "forbidden" | "self" | "colleague" | "subscription" | "business" };

export async function listConversationColleagues(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedColleagues> {
  const opened = await openStaff(input.sessionId, input.membershipId, input.now);
  if ("error" in opened) return opened;
  let blocked: ListedColleagues | null = null;
  const colleagues = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.userRole.findMany({
      where: { businessId: opened.businessId, deactivatedAt: null, userId: { not: opened.userId } },
      select: { role: true, user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    });
    const byUser = new Map<string, ConversationColleague>();
    for (const row of rows) {
      if (!byUser.has(row.user.id)) byUser.set(row.user.id, { userId: row.user.id, name: row.user.name, role: row.role });
    }
    return [...byUser.values()];
  });
  if (colleagues === null) return blocked ?? { error: "business" };
  return { outcome: "listed", colleagues };
}

/**
 * Open the one direct conversation for these two people.
 * Opening it again returns the same conversation and leaves the initiator unchanged.
 */
export async function openDirectConversation(input: {
  sessionId: unknown;
  membershipId: unknown;
  colleagueUserId: unknown;
  now?: Date;
}): Promise<OpenedConversation> {
  const opened = await openStaff(input.sessionId, input.membershipId, input.now);
  if ("error" in opened) return opened;
  if (typeof input.colleagueUserId !== "string" || !uuidPattern.test(input.colleagueUserId)) return { error: "colleague" };
  if (input.colleagueUserId.toLowerCase() === opened.userId.toLowerCase()) return { error: "self" };
  const colleagueUserId = input.colleagueUserId;
  let blocked: OpenedConversation | null = null;
  const conversation = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const colleague = await tx.userRole.findFirst({
      where: { businessId: opened.businessId, userId: colleagueUserId, deactivatedAt: null },
      select: { id: true },
    });
    if (colleague === null) {
      blocked = { error: "colleague" };
      return null;
    }
    const participantSetKey = createHash("sha256")
      .update([opened.userId, colleagueUserId].map((id) => id.toLowerCase()).sort().join(":"))
      .digest("hex");
    const existing = await tx.conversation.findFirst({
      where: { businessId: opened.businessId, participantSetKey },
      select: { id: true },
    });
    if (existing !== null) return { conversationId: existing.id, created: false };
    const created = await tx.conversation.create({
      data: {
        businessId: opened.businessId,
        participantSetKey,
        participants: {
          create: [
            { userId: opened.userId, isInitiator: true },
            { userId: colleagueUserId, isInitiator: false },
          ],
        },
      },
      select: { id: true },
    });
    return { conversationId: created.id, created: true };
  });
  if (conversation === null) return blocked ?? { error: "colleague" };
  return { outcome: "opened", ...conversation };
}

async function openStaff(sessionId: unknown, membershipId: unknown, now?: Date) {
  return openInviteMembership(sessionId, membershipId, now ?? new Date(), staffRoles);
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
