import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { hashAccountToken } from "./account-token.js";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const cleanerRoles = ["CLEANER"] as const;
const weekdays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;

type DayOfWeek = (typeof weekdays)[number];

export type CheckInChoice = {
  id: string;
  shiftName: string;
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
};

export type CheckInAttendanceResult =
  | {
      outcome: "checked-in";
      attendance: {
        id: string;
        siteId: string;
        siteName: string;
        siteCode: string;
        shiftName: string;
        checkedInAt: string;
        expectedDurationMinutes: number;
        expectedFinishAt: string;
      };
    }
  | { error: "choice"; assignments: CheckInChoice[] }
  | { error: "session" | "forbidden" | "business" | "subscription" | "label" | "assignment" | "open" };

/**
 * Check a cleaner in from the active site QR token.
 * A site id, site code, assignment id, or shift id cannot start check-in.
 * The server records the time and snapshots the shift duration.
 * A second open attendance at another site is refused.
 * Scanning the same site again returns the existing open attendance.
 * Two eligible shifts are not guessed; the cleaner must choose one.
 */
export async function checkInAttendance(input: {
  sessionId: unknown;
  membershipId: unknown;
  token: unknown;
  assignmentId?: unknown;
  now?: Date;
}): Promise<CheckInAttendanceResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.token !== "string" || input.token.trim() === "") {
    return { error: "label" };
  }
  const tokenHash = hashAccountToken(input.token.trim());
  let blocked: CheckInAttendanceResult | null = null;
  let checkedIn: CheckedInAttendance | null = null;
  try {
    checkedIn = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const label = await tx.qRLabel.findFirst({
      where: {
        tokenHash,
        labelStatus: "ACTIVE",
        site: { businessId: opened.businessId, status: { not: "INACTIVE" } },
      },
      select: { id: true, siteId: true, site: { select: { siteName: true, siteCode: true, timezone: true } } },
    });
    if (label === null) {
      blocked = { error: "label" };
      return null;
    }
    const today = calendarDate(now, label.site.timezone);
    const weekday = calendarWeekday(now, label.site.timezone);
    const candidates = await tx.siteAssignment.findMany({
      where: {
        cleanerUserId: opened.userId,
        assignmentStatus: "ACTIVE",
        shiftSchedule: {
          status: "ACTIVE",
          siteId: label.siteId,
        },
      },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        shiftSchedule: {
          select: {
            id: true,
            shiftName: true,
            dayOfWeek: true,
            recurrenceRule: true,
            plannedStartTime: true,
            expectedDurationMinutes: true,
            effectiveFrom: true,
            effectiveTo: true,
          },
        },
      },
    });
    const matches = candidates.filter((row) => assignmentCovers(row, today, weekday));
    const requestedId = typeof input.assignmentId === "string" ? input.assignmentId.trim() : "";
    const assignment = requestedId === ""
      ? (matches.length === 1 ? matches[0] : undefined)
      : matches.find((row) => row.id === requestedId);
    if (assignment === undefined) {
      if (requestedId === "" && matches.length > 1) {
        blocked = {
          error: "choice",
          assignments: matches.map((row) => ({
            id: row.id,
            shiftName: row.shiftSchedule.shiftName,
            plannedStartTime: row.shiftSchedule.plannedStartTime === null
              ? null
              : formatTime(row.shiftSchedule.plannedStartTime),
            expectedDurationMinutes: row.shiftSchedule.expectedDurationMinutes,
          })),
        };
        return null;
      }
      blocked = { error: "assignment" };
      return null;
    }
    const open = await tx.attendance.findFirst({
      where: { cleanerUserId: opened.userId, attendanceStatus: "CHECKED_IN" },
      select: {
        id: true,
        siteId: true,
        checkedInAt: true,
        expectedDurationMinutes: true,
        expectedFinishAt: true,
        site: { select: { siteName: true, siteCode: true } },
        shiftSchedule: { select: { shiftName: true } },
      },
    });
    if (open !== null) {
      if (open.siteId === label.siteId) {
        return {
          id: open.id,
          siteId: open.siteId,
          siteName: open.site.siteName,
          siteCode: open.site.siteCode,
          shiftName: open.shiftSchedule?.shiftName ?? "Shift",
          checkedInAt: open.checkedInAt.toISOString(),
          expectedDurationMinutes: open.expectedDurationMinutes,
          expectedFinishAt: open.expectedFinishAt.toISOString(),
        };
      }
      blocked = { error: "open" };
      return null;
    }
    const expectedDurationMinutes = assignment.shiftSchedule.expectedDurationMinutes;
    const expectedFinishAt = new Date(now.getTime() + expectedDurationMinutes * 60_000);
    const saved = await tx.attendance.create({
      data: {
        cleanerUserId: opened.userId,
        siteId: label.siteId,
        siteAssignmentId: assignment.id,
        shiftScheduleId: assignment.shiftSchedule.id,
        checkedInAt: now,
        expectedDurationMinutes,
        expectedFinishAt,
        attendanceStatus: "CHECKED_IN",
      },
      select: { id: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Attendance",
      entityId: saved.id,
      action: "ATTENDANCE_CHECKED_IN",
      afterData: {
        siteId: label.siteId,
        siteAssignmentId: assignment.id,
        shiftScheduleId: assignment.shiftSchedule.id,
        expectedDurationMinutes,
        attendanceStatus: "CHECKED_IN",
      },
    });
    return {
      id: saved.id,
      siteId: label.siteId,
      siteName: label.site.siteName,
      siteCode: label.site.siteCode,
      shiftName: assignment.shiftSchedule.shiftName,
      checkedInAt: now.toISOString(),
      expectedDurationMinutes,
      expectedFinishAt: expectedFinishAt.toISOString(),
    };
    });
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    return { error: "open" };
  }
  if (checkedIn === null) {
    return blocked ?? { error: "label" };
  }
  return { outcome: "checked-in", attendance: checkedIn };
}

type CheckedInAttendance = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  shiftName: string;
  checkedInAt: string;
  expectedDurationMinutes: number;
  expectedFinishAt: string;
};

function isUniqueConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function assignmentCovers(
  row: {
    startDate: Date;
    endDate: Date | null;
    shiftSchedule: {
      dayOfWeek: DayOfWeek | null;
      recurrenceRule: string | null;
      effectiveFrom: Date;
      effectiveTo: Date | null;
    };
  },
  today: string,
  weekday: DayOfWeek | null,
): boolean {
  if (utcDate(row.startDate) > today) return false;
  if (row.endDate !== null && utcDate(row.endDate) < today) return false;
  if (utcDate(row.shiftSchedule.effectiveFrom) > today) return false;
  if (row.shiftSchedule.effectiveTo !== null && utcDate(row.shiftSchedule.effectiveTo) < today) return false;
  const days = scheduledDays(row.shiftSchedule.recurrenceRule, row.shiftSchedule.dayOfWeek);
  return weekday !== null && days.includes(weekday);
}

function scheduledDays(recurrenceRule: string | null, dayOfWeek: DayOfWeek | null): DayOfWeek[] {
  const fromRule = (recurrenceRule ?? "")
    .split(",")
    .map((day) => day.trim())
    .filter((day): day is DayOfWeek => weekdays.includes(day as DayOfWeek));
  if (fromRule.length > 0) return fromRule;
  return dayOfWeek === null ? [] : [dayOfWeek];
}

function calendarDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function calendarWeekday(now: Date, timezone: string): DayOfWeek | null {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long" })
    .format(now)
    .toUpperCase();
  return weekdays.includes(name as DayOfWeek) ? (name as DayOfWeek) : null;
}

function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function formatTime(value: Date): string {
  return `${String(value.getUTCHours()).padStart(2, "0")}:${String(value.getUTCMinutes()).padStart(2, "0")}`;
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
