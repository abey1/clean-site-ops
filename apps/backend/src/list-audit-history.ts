import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

export type AuditHistoryRow = {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string;
  actorName: string | null;
};

export type AuditHistory =
  | { outcome: "listed"; events: AuditHistoryRow[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/** The owner reads audit rows for this business. The API role cannot change or delete them. */
export async function listAuditHistory(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<AuditHistory> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), ownerRoles);
  if ("error" in opened) return opened;
  let blocked: AuditHistory | null = null;
  const events = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.auditEvent.findMany({
      where: { businessId: opened.businessId },
      orderBy: [{ occurredAt: "desc" }, { id: "asc" }],
      select: { id: true, occurredAt: true, action: true, entityType: true, actor: { select: { name: true } } },
    });
  });
  if (events === null) return blocked ?? { error: "business" };
  return {
    outcome: "listed",
    events: events.map((event) => ({
      id: event.id,
      occurredAt: event.occurredAt.toISOString(),
      action: event.action,
      entityType: event.entityType,
      actorName: event.actor?.name ?? null,
    })),
  };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return null;
}
