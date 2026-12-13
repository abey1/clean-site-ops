import { createHash } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenedGroup =
  | { outcome: "opened"; conversationId: string; created: boolean }
  | { error: "session" | "forbidden" | "self" | "colleague" | "group" | "subscription" | "business" };

/**
 * Open the one conversation for this exact set of people.
 * The same set returns that conversation. A different set is another conversation.
 * People are not added to a conversation that already exists.
 */
export async function openGroupConversation(input: {
  sessionId: unknown;
  membershipId: unknown;
  colleagueUserIds: unknown;
  now?: Date;
}): Promise<OpenedGroup> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), staffRoles);
  if ("error" in opened) return opened;
  const colleagueIds = colleagueSet(input.colleagueUserIds, opened.userId);
  if (colleagueIds === "self") return { error: "self" };
  if (colleagueIds === "invalid") return { error: "colleague" };
  if (colleagueIds.length < 2) return { error: "group" };
  let blocked: OpenedGroup | null = null;
  const conversation = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const members = await tx.userRole.findMany({
      where: { businessId: opened.businessId, userId: { in: colleagueIds }, deactivatedAt: null },
      select: { userId: true },
    });
    const active = new Set(members.map((member) => member.userId.toLowerCase()));
    if (colleagueIds.some((id) => !active.has(id.toLowerCase()))) {
      blocked = { error: "colleague" };
      return null;
    }
    const participantSetKey = createHash("sha256")
      .update([opened.userId, ...colleagueIds].map((id) => id.toLowerCase()).sort().join(":"))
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
            ...colleagueIds.map((userId) => ({ userId, isInitiator: false })),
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

function colleagueSet(value: unknown, actorUserId: string): string[] | "self" | "invalid" {
  if (!Array.isArray(value)) return "invalid";
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !uuidPattern.test(item)) return "invalid";
    if (item.toLowerCase() === actorUserId.toLowerCase()) return "self";
    if (!ids.some((id) => id.toLowerCase() === item.toLowerCase())) ids.push(item);
  }
  return ids;
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
