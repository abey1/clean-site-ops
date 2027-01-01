import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AssignedSiteSupervisor = {
  userId: string;
  name: string;
  email: string;
};

export type SiteSupervisorChoice = {
  userId: string;
  name: string;
  email: string;
  assignedSiteCount: number;
};

export type ListSiteSupervisorsResult =
  | {
      outcome: "listed";
      supervisors: SiteSupervisorChoice[];
      assigned: AssignedSiteSupervisor | null;
    }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" };

export type AssignSiteSupervisorResult =
  | {
      outcome: "assigned";
      supervisorName: string;
      supervisorEmail: string;
      replaced: boolean;
    }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "supervisor" | "conflict" };

/**
 * Active supervisors in the signed-in business.
 * The owner or receptionist can choose one for a site.
 */
export async function listSiteSupervisors(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId?: unknown;
  now?: Date;
}): Promise<ListSiteSupervisorsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRoles);
  if ("error" in opened) {
    return opened;
  }
  const siteId = optionalSiteId(input.siteId);
  if (siteId === "invalid") {
    return { error: "site" };
  }
  let blocked: ListSiteSupervisorsResult | null = null;
  const listed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    let assigned: AssignedSiteSupervisor | null = null;
    if (siteId !== null) {
      const site = await tx.site.findFirst({
        where: { id: siteId, businessId: opened.businessId },
        select: { supervisorId: true },
      });
      if (site === null) {
        blocked = { error: "site" };
        return null;
      }
      assigned = await assignedSupervisor(tx, site.supervisorId);
    }
    const roles = await tx.userRole.findMany({
      where: { businessId: opened.businessId, role: "SUPERVISOR", deactivatedAt: null },
      select: { userId: true },
    });
    const profiles = await tx.supervisorProfile.findMany({
      where: {
        businessId: opened.businessId,
        userId: { in: roles.map((role) => role.userId) },
        supervisorStatus: "ACTIVE",
      },
      select: { userId: true },
    });
    const users = await tx.user.findMany({
      where: {
        id: { in: profiles.map((profile) => profile.userId) },
        accountStatus: "ACTIVE",
      },
      select: { id: true, name: true, email: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    const counts = await tx.site.groupBy({
      by: ["supervisorId"],
      where: {
        businessId: opened.businessId,
        supervisorId: { in: users.map((user) => user.id) },
      },
      _count: { _all: true },
    });
    const countBySupervisor = new Map(
      counts
        .filter((row) => row.supervisorId !== null)
        .map((row) => [row.supervisorId as string, row._count._all]),
    );
    const currentId = assigned?.userId ?? null;
    return {
      assigned,
      supervisors: users
        .filter((user) => user.id !== currentId)
        .map((user) => ({
          userId: user.id,
          name: user.name,
          email: user.email,
          assignedSiteCount: countBySupervisor.get(user.id) ?? 0,
        })),
    };
  });
  if (listed === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", supervisors: listed.supervisors, assigned: listed.assigned };
}

/**
 * Point one site at a supervisor who already has an active supervisor role
 * and a supervisor profile in the signed-in business.
 * The owner or receptionist can replace the current supervisor. The site row stays.
 */
export async function assignSiteSupervisor(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  supervisorUserId: unknown;
  expectedSupervisorUserId?: unknown;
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
  const expected = optionalSupervisorId(input.expectedSupervisorUserId);
  if (expected === "invalid") {
    return { error: "conflict" };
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
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Site" WHERE id = ${siteId}::uuid AND "businessId" = ${opened.businessId}::uuid FOR UPDATE
    `;
    const current = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId },
      select: { id: true, supervisorId: true },
    });
    if (current === null) {
      blocked = { error: "site" };
      return null;
    }
    if (expected !== "omitted" && (current.supervisorId ?? null) !== expected) {
      blocked = { error: "conflict" };
      return null;
    }
    const eligible = await eligibleSupervisor(tx, opened.businessId, supervisorUserId);
    if (eligible === null) {
      blocked = { error: "supervisor" };
      return null;
    }
    if (current.supervisorId === supervisorUserId) {
      return { name: eligible.name, email: eligible.email, replaced: false };
    }
    const marked = await tx.site.updateMany({
      where: {
        id: current.id,
        businessId: opened.businessId,
        supervisorId: current.supervisorId,
      },
      data: { supervisorId: supervisorUserId },
    });
    if (marked.count !== 1) {
      blocked = { error: "conflict" };
      return null;
    }
    const replaced = current.supervisorId !== null;
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Site",
      entityId: current.id,
      action: replaced ? "SITE_SUPERVISOR_REPLACED" : "SITE_SUPERVISOR_SET",
      beforeData: { supervisorUserId: current.supervisorId ?? "none" },
      afterData: {
        supervisorUserId,
        previousSupervisorUserId: current.supervisorId ?? "none",
        actorRole: opened.role,
        assignmentKind: replaced ? "replacement" : "initial",
      },
    });
    return { name: eligible.name, email: eligible.email, replaced };
  });
  if (assigned === null) {
    return blocked ?? { error: "site" };
  }
  return {
    outcome: "assigned",
    supervisorName: assigned.name,
    supervisorEmail: assigned.email,
    replaced: assigned.replaced,
  };
}

async function assignedSupervisor(
  tx: Prisma.TransactionClient,
  supervisorId: string | null,
): Promise<AssignedSiteSupervisor | null> {
  if (supervisorId === null) {
    return null;
  }
  const user = await tx.user.findFirst({
    where: { id: supervisorId },
    select: { id: true, name: true, email: true },
  });
  if (user === null) {
    return null;
  }
  return { userId: user.id, name: user.name, email: user.email };
}

async function eligibleSupervisor(
  tx: Prisma.TransactionClient,
  businessId: string,
  userId: string,
): Promise<{ name: string; email: string } | null> {
  const role = await tx.userRole.findFirst({
    where: {
      userId,
      businessId,
      role: "SUPERVISOR",
      deactivatedAt: null,
    },
    select: { id: true },
  });
  const profile = await tx.supervisorProfile.findFirst({
    where: { userId, businessId, supervisorStatus: "ACTIVE" },
    select: { userId: true },
  });
  const supervisor = await tx.user.findFirst({
    where: { id: userId, accountStatus: "ACTIVE" },
    select: { name: true, email: true },
  });
  if (role === null || profile === null || supervisor === null) {
    return null;
  }
  return supervisor;
}

function optionalSiteId(value: unknown): string | null | "invalid" {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    return "invalid";
  }
  return value;
}

function optionalSupervisorId(value: unknown): string | null | "omitted" | "invalid" {
  if (value === undefined) {
    return "omitted";
  }
  if (value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    return "invalid";
  }
  return value;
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
