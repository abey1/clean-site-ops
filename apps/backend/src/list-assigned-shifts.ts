import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const cleanerRoles = ["CLEANER"] as const;
const weekdays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;

type DayOfWeek = (typeof weekdays)[number];

export type AssignedShift = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  timezone: string;
  siteStatus: "DRAFT" | "ACTIVE" | "INACTIVE";
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  accessInstructions: string | null;
  supervisorUserId: string | null;
  supervisorName: string | null;
  supervisorEmail: string | null;
  supervisorPhone: string | null;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  scheduleStatus: "ACTIVE" | "PAUSED" | "CANCELLED";
  startDate: string;
  endDate: string | null;
  assignmentStatus: "ACTIVE" | "PAUSED" | "ENDED";
};

export type ListAssignedShiftsResult =
  | { outcome: "listed"; assignments: AssignedShift[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * The signed-in cleaner sees their own shift assignments and the shift times.
 * Assignments for other cleaners are not included. There is no task list.
 */
export async function listAssignedShifts(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListAssignedShiftsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListAssignedShiftsResult | null = null;
  const assignments = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.siteAssignment.findMany({
      where: {
        cleanerUserId: opened.userId,
        shiftSchedule: { site: { businessId: opened.businessId } },
      },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        assignmentStatus: true,
        shiftSchedule: {
          select: {
            shiftName: true,
            dayOfWeek: true,
            recurrenceRule: true,
            plannedStartTime: true,
            expectedDurationMinutes: true,
            effectiveFrom: true,
            effectiveTo: true,
            status: true,
            site: {
              select: {
                id: true,
                siteName: true,
                siteCode: true,
                timezone: true,
                status: true,
                addressLine1: true,
                addressLine2: true,
                suburb: true,
                state: true,
                postcode: true,
                country: true,
                accessInstructions: true,
                supervisor: { select: { id: true, name: true, email: true, phone: true } },
              },
            },
          },
        },
      },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      siteId: row.shiftSchedule.site.id,
      siteName: row.shiftSchedule.site.siteName,
      siteCode: row.shiftSchedule.site.siteCode,
      timezone: row.shiftSchedule.site.timezone,
      siteStatus: row.shiftSchedule.site.status,
      addressLine1: row.shiftSchedule.site.addressLine1,
      addressLine2: row.shiftSchedule.site.addressLine2,
      suburb: row.shiftSchedule.site.suburb,
      state: row.shiftSchedule.site.state,
      postcode: row.shiftSchedule.site.postcode,
      country: row.shiftSchedule.site.country,
      accessInstructions: row.shiftSchedule.site.accessInstructions,
      supervisorUserId: row.shiftSchedule.site.supervisor?.id ?? null,
      supervisorName: row.shiftSchedule.site.supervisor?.name ?? null,
      supervisorEmail: row.shiftSchedule.site.supervisor?.email ?? null,
      supervisorPhone: row.shiftSchedule.site.supervisor?.phone ?? null,
      shiftName: row.shiftSchedule.shiftName,
      days: readDays(row.shiftSchedule.recurrenceRule, row.shiftSchedule.dayOfWeek),
      plannedStartTime: row.shiftSchedule.plannedStartTime === null
        ? null
        : formatTime(row.shiftSchedule.plannedStartTime),
      expectedDurationMinutes: row.shiftSchedule.expectedDurationMinutes,
      effectiveFrom: formatDate(row.shiftSchedule.effectiveFrom),
      effectiveTo: row.shiftSchedule.effectiveTo === null ? null : formatDate(row.shiftSchedule.effectiveTo),
      scheduleStatus: row.shiftSchedule.status,
      startDate: formatDate(row.startDate),
      endDate: row.endDate === null ? null : formatDate(row.endDate),
      assignmentStatus: row.assignmentStatus,
    }));
  });
  if (assignments === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", assignments };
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
