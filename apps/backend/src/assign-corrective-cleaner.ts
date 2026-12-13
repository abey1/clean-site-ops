import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const supervisorRoles = ["SUPERVISOR"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CorrectiveItem = {
  resultId: string;
  siteName: string;
  itemLabel: string;
  responsibleCleanerId: string | null;
};

export type CleanerChoice = { userId: string; name: string };

export type ListedCorrectiveWork =
  | { outcome: "listed"; items: CorrectiveItem[]; cleaners: CleanerChoice[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type AssignedCleaner =
  | { outcome: "assigned"; resultId: string }
  | { error: "session" | "forbidden" | "item" | "cleaner" | "subscription" | "business" };

/**
 * Needs-attention items this supervisor can assign, and the active cleaners in the business.
 */
export async function listCorrectiveWork(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedCorrectiveWork> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  let blocked: ListedCorrectiveWork | null = null;
  const listed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const items = await tx.inspectionItemResult.findMany({
      where: {
        outcome: "NEEDS_ATTENTION",
        status: { in: ["OPEN", "FURTHER_ATTENTION"] },
        inspection: {
          supervisorId: opened.userId,
          status: { not: "IN_PROGRESS" },
          site: { businessId: opened.businessId, supervisorId: opened.userId },
        },
      },
      select: {
        id: true,
        responsibleCleanerId: true,
        templateItem: { select: { itemLabel: true } },
        inspection: { select: { site: { select: { siteName: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
    const cleaners = await tx.userRole.findMany({
      where: {
        businessId: opened.businessId,
        role: "CLEANER",
        deactivatedAt: null,
        user: { cleanerProfiles: { some: { businessId: opened.businessId, employmentStatus: "ACTIVE" } } },
      },
      select: { userId: true, user: { select: { name: true } } },
      orderBy: { user: { name: "asc" } },
    });
    return {
      items: items.map((item) => ({
        resultId: item.id,
        siteName: item.inspection.site.siteName,
        itemLabel: item.templateItem.itemLabel,
        responsibleCleanerId: item.responsibleCleanerId,
      })),
      cleaners: cleaners.map((cleaner) => ({ userId: cleaner.userId, name: cleaner.user.name })),
    };
  });
  if (listed === null) return blocked ?? { error: "business" };
  return { outcome: "listed", ...listed };
}

/**
 * Record the cleaner responsible for one needs-attention item.
 */
export async function assignCorrectiveCleaner(input: {
  sessionId: unknown;
  membershipId: unknown;
  resultId: unknown;
  cleanerUserId: unknown;
  now?: Date;
}): Promise<AssignedCleaner> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  if (typeof input.resultId !== "string" || !uuidPattern.test(input.resultId)) return { error: "item" };
  if (typeof input.cleanerUserId !== "string" || !uuidPattern.test(input.cleanerUserId)) return { error: "cleaner" };
  const resultId = input.resultId;
  const cleanerUserId = input.cleanerUserId;
  let blocked: AssignedCleaner | null = null;
  const assigned = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const item = await tx.inspectionItemResult.findFirst({
      where: {
        id: resultId,
        outcome: "NEEDS_ATTENTION",
        status: { in: ["OPEN", "FURTHER_ATTENTION"] },
        inspection: {
          supervisorId: opened.userId,
          status: { not: "IN_PROGRESS" },
          site: { businessId: opened.businessId, supervisorId: opened.userId },
        },
      },
      select: { id: true },
    });
    if (item === null) {
      blocked = { error: "item" };
      return null;
    }
    const cleaner = await tx.userRole.findFirst({
      where: {
        userId: cleanerUserId,
        businessId: opened.businessId,
        role: "CLEANER",
        deactivatedAt: null,
        user: { cleanerProfiles: { some: { businessId: opened.businessId, employmentStatus: "ACTIVE" } } },
      },
      select: { userId: true },
    });
    if (cleaner === null) {
      blocked = { error: "cleaner" };
      return null;
    }
    await tx.inspectionItemResult.update({
      where: { id: item.id },
      data: { responsibleCleanerId: cleaner.userId },
    });
    return item.id;
  });
  if (assigned === null) return blocked ?? { error: "item" };
  return { outcome: "assigned", resultId: assigned };
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
