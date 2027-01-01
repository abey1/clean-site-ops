import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const weekdays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
const scheduleStatuses = ["ACTIVE", "PAUSED", "CANCELLED"] as const;
const assignmentStatuses = ["ACTIVE", "PAUSED", "ENDED"] as const;

type DayOfWeek = (typeof weekdays)[number];
type ScheduleStatus = (typeof scheduleStatuses)[number];
type AssignmentStatus = (typeof assignmentStatuses)[number];

export type ListedShiftAssignment = {
  id: string;
  cleanerUserId: string;
  cleanerName: string;
  cleanerEmail: string;
  startDate: string;
  endDate: string | null;
  assignmentStatus: AssignmentStatus;
};

export type ListedSiteShift = {
  id: string;
  siteId: string;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: ScheduleStatus;
  assignments: ListedShiftAssignment[];
};

export type ListSiteShiftsResult =
  | { outcome: "listed"; shifts: ListedSiteShift[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * The owner sees every shift in the signed-in business.
 * A supervisor sees shifts on sites assigned to that supervisor.
 * A receptionist or cleaner cannot view this list.
 */
export async function listSiteShifts(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListSiteShiftsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListSiteShiftsResult | null = null;
  const shifts = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.shiftSchedule.findMany({
      where: {
        site:
          opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST"
            ? { businessId: opened.businessId }
            : { businessId: opened.businessId, supervisorId: opened.userId },
      },
      orderBy: [{ shiftName: "asc" }, { id: "asc" }],
      select: {
        id: true,
        siteId: true,
        shiftName: true,
        dayOfWeek: true,
        recurrenceRule: true,
        plannedStartTime: true,
        expectedDurationMinutes: true,
        effectiveFrom: true,
        effectiveTo: true,
        status: true,
        siteAssignments: {
          orderBy: [{ startDate: "asc" }, { id: "asc" }],
          select: {
            id: true,
            startDate: true,
            endDate: true,
            assignmentStatus: true,
            cleanerUserId: true,
            cleaner: { select: { name: true, email: true } },
          },
        },
      },
    });
  });
  if (shifts === null) {
    return blocked ?? { error: "business" };
  }
  return {
    outcome: "listed",
    shifts: shifts.map((shift) => ({
      id: shift.id,
      siteId: shift.siteId,
      shiftName: shift.shiftName,
      days: readDays(shift.recurrenceRule, shift.dayOfWeek),
      plannedStartTime: shift.plannedStartTime === null ? null : formatTime(shift.plannedStartTime),
      expectedDurationMinutes: shift.expectedDurationMinutes,
      effectiveFrom: formatDate(shift.effectiveFrom),
      effectiveTo: shift.effectiveTo === null ? null : formatDate(shift.effectiveTo),
      status: shift.status,
      assignments: shift.siteAssignments.map((assignment) => ({
        id: assignment.id,
        cleanerUserId: assignment.cleanerUserId,
        cleanerName: assignment.cleaner.name,
        cleanerEmail: assignment.cleaner.email,
        startDate: formatDate(assignment.startDate),
        endDate: assignment.endDate === null ? null : formatDate(assignment.endDate),
        assignmentStatus: assignment.assignmentStatus,
      })),
    })),
  };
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

function readDays(recurrenceRule: string | null, dayOfWeek: DayOfWeek | null): DayOfWeek[] {
  const fromRule = (recurrenceRule ?? "")
    .split(",")
    .map((day) => day.trim())
    .filter((day): day is DayOfWeek => weekdays.includes(day as DayOfWeek));
  if (fromRule.length > 0) return fromRule;
  return dayOfWeek === null ? [] : [dayOfWeek];
}

function formatTime(value: Date): string {
  return `${String(value.getUTCHours()).padStart(2, "0")}:${String(value.getUTCMinutes()).padStart(2, "0")}`;
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}
