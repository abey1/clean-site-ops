import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SiteSupervisorChoice = {
  userId: string;
  name: string;
};

export type ListSiteSupervisorsResult =
  | { outcome: "listed"; supervisors: SiteSupervisorChoice[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

export type AssignSiteSupervisorResult =
  | { outcome: "assigned"; supervisorName: string }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "supervisor" };

/**
 * Active supervisors in the signed-in business.
 * Only the business owner can choose one for a site.
 */
export async function listSiteSupervisors(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListSiteSupervisorsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListSiteSupervisorsResult | null = null;
  const supervisors = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const roles = await tx.userRole.findMany({
      where: { businessId: opened.businessId, role: "SUPERVISOR", deactivatedAt: null },
      select: { userId: true },
    });
    const profiles = await tx.supervisorProfile.findMany({
      where: { businessId: opened.businessId, userId: { in: roles.map((role) => role.userId) } },
      select: { userId: true },
    });
    const users = await tx.user.findMany({
      where: { id: { in: profiles.map((profile) => profile.userId) } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return users.map((user) => ({ userId: user.id, name: user.name }));
  });
  if (supervisors === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", supervisors };
}

/**
 * Point one site at a supervisor who already has an active supervisor role
 * and a supervisor profile in the signed-in business.
 * The owner can replace the current supervisor. The site row stays.
 */
export async function assignSiteSupervisor(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  supervisorUserId: unknown;
  now?: Date;
}): Promise<AssignSiteSupervisorResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) {
    return { error: "site" };
  }
  if (typeof input.supervisorUserId !== "string" || !uuidPattern.test(input.supervisorUserId)) {
    return { error: "supervisor" };
  }
  const siteId = input.siteId;
  const supervisorUserId = input.supervisorUserId;
  let blocked: AssignSiteSupervisorResult | null = null;
  const assigned = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId },
      select: { id: true, supervisorId: true },
    });
    if (current === null) {
      blocked = { error: "site" };
      return null;
    }
    const role = await tx.userRole.findFirst({
      where: {
        userId: supervisorUserId,
        businessId: opened.businessId,
        role: "SUPERVISOR",
        deactivatedAt: null,
      },
      select: { id: true },
    });
    const profile = await tx.supervisorProfile.findFirst({
      where: { userId: supervisorUserId, businessId: opened.businessId },
      select: { userId: true },
    });
    const supervisor = await tx.user.findFirst({
      where: { id: supervisorUserId },
      select: { name: true },
    });
    if (role === null || profile === null || supervisor === null) {
      blocked = { error: "supervisor" };
      return null;
    }
    const marked = await tx.site.updateMany({
      where: { id: current.id, businessId: opened.businessId },
      data: { supervisorId: supervisorUserId },
    });
    if (marked.count !== 1) {
      throw new Error("The site supervisor could not be saved.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Site",
      entityId: current.id,
      action: "SITE_SUPERVISOR_SET",
      beforeData: { supervisorUserId: current.supervisorId ?? "none" },
      afterData: { supervisorUserId },
    });
    return supervisor.name;
  });
  if (assigned === null) {
    return blocked ?? { error: "site" };
  }
  return { outcome: "assigned", supervisorName: assigned };
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { status: true },
  });
  if (business === null || business.status !== "ACTIVE") {
    return "business";
  }
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false }
    : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
