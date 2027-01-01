import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export type ShiftCleanerChoice = {
  userId: string;
  name: string;
  email: string;
};

export type ListShiftCleanersResult =
  | { outcome: "listed"; cleaners: ShiftCleanerChoice[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

export type AssignedCleaner = {
  id: string;
  shiftScheduleId: string;
  cleanerName: string;
  startDate: string;
  endDate: string | null;
  assignmentStatus: "ACTIVE";
};

export type AssignCleanerToShiftResult =
  | { outcome: "assigned"; assignment: AssignedCleaner }
  | {
      error:
        | "session"
        | "forbidden"
        | "business"
        | "subscription"
        | "schedule"
        | "cancelled"
        | "cleaner"
        | "assigned"
        | "details";
    };

/**
 * Active cleaners in the signed-in business.
 * An owner or a supervisor uses the list to assign a cleaner to a shift.
 */
export async function listShiftCleaners(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListShiftCleanersResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListShiftCleanersResult | null = null;
  const cleaners = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const roles = await tx.userRole.findMany({
      where: { businessId: opened.businessId, role: "CLEANER", deactivatedAt: null },
      select: { userId: true },
    });
    const profiles = await tx.cleanerProfile.findMany({
      where: {
        businessId: opened.businessId,
        userId: { in: roles.map((role) => role.userId) },
        employmentStatus: "ACTIVE",
      },
      select: { userId: true },
    });
    const users = await tx.user.findMany({
      where: { id: { in: profiles.map((profile) => profile.userId) }, accountStatus: "ACTIVE" },
      select: { id: true, name: true, email: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return users.map((user) => ({ userId: user.id, name: user.name, email: user.email }));
  });
  if (cleaners === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", cleaners };
}

/**
 * Link one cleaner to one shift schedule.
 * The assignment is not a site membership.
 * An owner can assign a cleaner to a shift in the signed-in business.
 * A supervisor can assign a cleaner to a shift on a site assigned to that supervisor.
 * A cancelled shift cannot take a new assignment.
 * An open assignment for the same cleaner and shift is kept as it is.
 */
export async function assignCleanerToShift(input: {
  sessionId: unknown;
  membershipId: unknown;
  scheduleId: unknown;
  cleanerUserId: unknown;
  startDate: unknown;
  endDate?: unknown;
  now?: Date;
}): Promise<AssignCleanerToShiftResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.scheduleId !== "string" || !uuidPattern.test(input.scheduleId)) {
    return { error: "schedule" };
  }
  if (typeof input.cleanerUserId !== "string" || !uuidPattern.test(input.cleanerUserId)) {
    return { error: "cleaner" };
  }
  const scheduleId = input.scheduleId;
  const cleanerUserId = input.cleanerUserId;
  let blocked: AssignCleanerToShiftResult | null = null;
  const assigned = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.shiftSchedule.findFirst({
      where: { id: scheduleId },
      select: {
        id: true,
        status: true,
        site: { select: { businessId: true, status: true, supervisorId: true } },
      },
    });
    if (
      current === null ||
      current.site.businessId !== opened.businessId ||
      current.site.status === "INACTIVE" ||
      (opened.role === "SUPERVISOR" && current.site.supervisorId !== opened.userId)
    ) {
      blocked = { error: "schedule" };
      return null;
    }
    if (current.status === "CANCELLED") {
      blocked = { error: "cancelled" };
      return null;
    }
    const dates = readDates(input.startDate, input.endDate);
    if (dates === null) {
      blocked = { error: "details" };
      return null;
    }
    const role = await tx.userRole.findFirst({
      where: {
        userId: cleanerUserId,
        businessId: opened.businessId,
        role: "CLEANER",
        deactivatedAt: null,
      },
      select: { id: true },
    });
    const profile = await tx.cleanerProfile.findFirst({
      where: {
        userId: cleanerUserId,
        businessId: opened.businessId,
        employmentStatus: "ACTIVE",
      },
      select: { userId: true },
    });
    const cleaner = await tx.user.findFirst({
      where: { id: cleanerUserId, accountStatus: "ACTIVE" },
      select: { id: true, name: true },
    });
    if (role === null || profile === null || cleaner === null) {
      blocked = { error: "cleaner" };
      return null;
    }
    const start = new Date(`${dates.startDate}T00:00:00.000Z`);
    const openAssignment = await tx.siteAssignment.findFirst({
      where: {
        shiftScheduleId: current.id,
        cleanerUserId,
        OR: [
          { assignmentStatus: { not: "ENDED" } },
          { startDate: start },
        ],
      },
      select: { id: true },
    });
    if (openAssignment !== null) {
      blocked = { error: "assigned" };
      return null;
    }
    const saved = await tx.siteAssignment.create({
      data: {
        shiftScheduleId: current.id,
        cleanerUserId,
        startDate: start,
        endDate: dates.endDate === null ? null : new Date(`${dates.endDate}T00:00:00.000Z`),
        assignmentStatus: "ACTIVE",
        createdByUserId: opened.userId,
      },
      select: { id: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "SiteAssignment",
      entityId: saved.id,
      action: "SITE_ASSIGNMENT_CREATED",
      afterData: {
        shiftScheduleId: current.id,
        cleanerUserId,
        startDate: dates.startDate,
        endDate: dates.endDate ?? "none",
        assignmentStatus: "ACTIVE",
      },
    });
    return {
      id: saved.id,
      shiftScheduleId: current.id,
      cleanerName: cleaner.name,
      startDate: dates.startDate,
      endDate: dates.endDate,
      assignmentStatus: "ACTIVE" as const,
    };
  });
  if (assigned === null) {
    return blocked ?? { error: "schedule" };
  }
  return { outcome: "assigned", assignment: assigned };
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

function readDates(
  startValue: unknown,
  endValue: unknown,
): { startDate: string; endDate: string | null } | null {
  const startDate = readDate(startValue);
  if (startDate === null) return null;
  if (endValue === undefined || endValue === null || endValue === "") {
    return { startDate, endDate: null };
  }
  const endDate = readDate(endValue);
  if (endDate === null || endDate < startDate) return null;
  return { startDate, endDate };
}

function readDate(value: unknown): string | null {
  if (typeof value !== "string" || !datePattern.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== value) return null;
  return value;
}
