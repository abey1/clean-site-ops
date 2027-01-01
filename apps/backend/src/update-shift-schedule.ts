import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const days = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

type DayOfWeek = (typeof days)[number];
type ScheduleStatus = "ACTIVE" | "PAUSED";

export type UpdatedShift = {
  id: string;
  siteId: string;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: ScheduleStatus;
};

export type UpdateShiftScheduleResult =
  | { outcome: "updated"; shift: UpdatedShift }
  | {
      error:
        | "session"
        | "forbidden"
        | "business"
        | "subscription"
        | "schedule"
        | "cancelled"
        | "future"
        | "details";
    };

type ShiftInput = {
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
};

/**
 * Change a shift that has not been cancelled and has not already ended.
 * An owner can change any shift in the signed-in business.
 * A supervisor can change a shift on a site assigned to that supervisor.
 * Attendance already recorded keeps the duration it snapshotted.
 */
export async function updateShiftSchedule(input: {
  sessionId: unknown;
  membershipId: unknown;
  scheduleId: unknown;
  shiftName: unknown;
  days?: unknown;
  dayOfWeek?: unknown;
  plannedStartTime: unknown;
  expectedDurationMinutes: unknown;
  effectiveFrom: unknown;
  effectiveTo?: unknown;
  now?: Date;
}): Promise<UpdateShiftScheduleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.scheduleId !== "string" || !uuidPattern.test(input.scheduleId)) {
    return { error: "schedule" };
  }
  const scheduleId = input.scheduleId;
  let blocked: UpdateShiftScheduleResult | null = null;
  const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { status: true },
    });
    if (business === null || business.status !== "ACTIVE") {
      blocked = { error: "business" };
      return null;
    }
    const subscription = await tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { status: true, plan: true },
    });
    const entitlement = subscription === null
      ? { operationalAccess: false }
      : evaluateSubscriptionEntitlement(subscription);
    if (!entitlement.operationalAccess) {
      blocked = { error: "subscription" };
      return null;
    }
    const current = await tx.shiftSchedule.findFirst({
      where: { id: scheduleId },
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
        site: { select: { businessId: true, status: true, supervisorId: true, timezone: true } },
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
    const today = calendarDate(now, current.site.timezone);
    const currentEnd = current.effectiveTo === null ? null : formatDate(current.effectiveTo);
    if (currentEnd !== null && currentEnd < today) {
      blocked = { error: "future" };
      return null;
    }
    const shift = readShift(input);
    if (shift === null) {
      blocked = { error: "details" };
      return null;
    }
    const startHour = Number(shift.plannedStartTime.slice(0, 2));
    const startMinute = Number(shift.plannedStartTime.slice(3, 5));
    const onlyDay = shift.days.length === 1 ? shift.days[0] : null;
    const marked = await tx.shiftSchedule.updateMany({
      where: { id: current.id, siteId: current.siteId, status: { not: "CANCELLED" } },
      data: {
        shiftName: shift.shiftName,
        dayOfWeek: onlyDay ?? null,
        recurrenceRule: shift.days.join(","),
        plannedStartTime: new Date(Date.UTC(1970, 0, 1, startHour, startMinute, 0)),
        expectedDurationMinutes: shift.expectedDurationMinutes,
        effectiveFrom: new Date(`${shift.effectiveFrom}T00:00:00.000Z`),
        effectiveTo: shift.effectiveTo === null ? null : new Date(`${shift.effectiveTo}T00:00:00.000Z`),
      },
    });
    if (marked.count !== 1) {
      throw new Error("The shift could not be saved.");
    }
    const previousDays = storedDays(current.dayOfWeek, current.recurrenceRule);
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "ShiftSchedule",
      entityId: current.id,
      action: "SHIFT_SCHEDULE_UPDATED",
      beforeData: {
        shiftName: current.shiftName,
        days: previousDays.join(","),
        plannedStartTime: current.plannedStartTime === null ? "none" : formatTime(current.plannedStartTime),
        expectedDurationMinutes: current.expectedDurationMinutes,
        effectiveFrom: formatDate(current.effectiveFrom),
        effectiveTo: current.effectiveTo === null ? "none" : formatDate(current.effectiveTo),
      },
      afterData: {
        shiftName: shift.shiftName,
        days: shift.days.join(","),
        plannedStartTime: shift.plannedStartTime,
        expectedDurationMinutes: shift.expectedDurationMinutes,
        effectiveFrom: shift.effectiveFrom,
        effectiveTo: shift.effectiveTo ?? "none",
      },
    });
    return {
      id: current.id,
      siteId: current.siteId,
      shiftName: shift.shiftName,
      days: shift.days,
      plannedStartTime: shift.plannedStartTime,
      expectedDurationMinutes: shift.expectedDurationMinutes,
      effectiveFrom: shift.effectiveFrom,
      effectiveTo: shift.effectiveTo,
      status: current.status,
    };
  });
  if (updated === null) {
    return blocked ?? { error: "schedule" };
  }
  return { outcome: "updated", shift: updated };
}

function readShift(input: {
  shiftName: unknown;
  days?: unknown;
  dayOfWeek?: unknown;
  plannedStartTime: unknown;
  expectedDurationMinutes: unknown;
  effectiveFrom: unknown;
  effectiveTo?: unknown;
}): ShiftInput | null {
  if (typeof input.shiftName !== "string") return null;
  const shiftName = input.shiftName.trim();
  if (shiftName.length < 1 || shiftName.length > 100) return null;
  const selected = readDays(input.days, input.dayOfWeek);
  if (selected === null) return null;
  if (typeof input.plannedStartTime !== "string" || !timePattern.test(input.plannedStartTime)) return null;
  if (
    typeof input.expectedDurationMinutes !== "number" ||
    !Number.isInteger(input.expectedDurationMinutes) ||
    input.expectedDurationMinutes < 1 ||
    input.expectedDurationMinutes > 1440
  ) {
    return null;
  }
  if (typeof input.effectiveFrom !== "string" || !isCalendarDate(input.effectiveFrom)) return null;
  let effectiveTo: string | null = null;
  if (input.effectiveTo !== undefined && input.effectiveTo !== null && input.effectiveTo !== "") {
    if (typeof input.effectiveTo !== "string" || !isCalendarDate(input.effectiveTo)) return null;
    if (input.effectiveTo < input.effectiveFrom) return null;
    effectiveTo = input.effectiveTo;
  }
  return {
    shiftName,
    days: selected,
    plannedStartTime: input.plannedStartTime,
    expectedDurationMinutes: input.expectedDurationMinutes,
    effectiveFrom: input.effectiveFrom,
    effectiveTo,
  };
}

function readDays(daysInput: unknown, dayOfWeek: unknown): DayOfWeek[] | null {
  const raw = Array.isArray(daysInput)
    ? daysInput
    : typeof dayOfWeek === "string"
      ? [dayOfWeek]
      : null;
  if (raw === null || raw.length === 0 || raw.length > days.length) return null;
  const chosen = new Set<DayOfWeek>();
  for (const day of raw) {
    if (typeof day !== "string" || !days.includes(day as DayOfWeek) || chosen.has(day as DayOfWeek)) {
      return null;
    }
    chosen.add(day as DayOfWeek);
  }
  return days.filter((day) => chosen.has(day));
}

function storedDays(dayOfWeek: string | null, recurrenceRule: string | null): DayOfWeek[] {
  if (recurrenceRule !== null && recurrenceRule !== "") {
    return days.filter((day) => recurrenceRule.split(",").includes(day));
  }
  return days.filter((day) => day === dayOfWeek);
}

function isCalendarDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function calendarDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function formatTime(value: Date): string {
  return `${String(value.getUTCHours()).padStart(2, "0")}:${String(value.getUTCMinutes()).padStart(2, "0")}`;
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}
