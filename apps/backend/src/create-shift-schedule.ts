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

export type CreatedShift = {
  id: string;
  siteId: string;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: "ACTIVE";
};

export type CreateShiftScheduleResult =
  | { outcome: "created"; shift: CreatedShift }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "details" };

type ShiftInput = {
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
};

/**
 * Create one shift on a site.
 * The selected weekdays and the effective dates are the recurrence.
 * One schedule row is stored. Separate shift occurrences are not created.
 * An owner can schedule any site in the signed-in business.
 * A supervisor can schedule a site assigned to that supervisor.
 * The shift starts active. A later story can pause or cancel it.
 */
export async function createShiftSchedule(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  shiftName: unknown;
  days?: unknown;
  dayOfWeek?: unknown;
  plannedStartTime: unknown;
  expectedDurationMinutes: unknown;
  effectiveFrom: unknown;
  effectiveTo?: unknown;
  now?: Date;
}): Promise<CreateShiftScheduleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) {
    return { error: "site" };
  }
  const siteId = input.siteId;
  let blocked: CreateShiftScheduleResult | null = null;
  const created = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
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
    const site = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId },
      select: { id: true, status: true, supervisorId: true },
    });
    if (
      site === null ||
      site.status === "INACTIVE" ||
      (opened.role === "SUPERVISOR" && site.supervisorId !== opened.userId)
    ) {
      blocked = { error: "site" };
      return null;
    }
    const shift = readShift(input);
    if (shift === null) {
      blocked = { error: "details" };
      return null;
    }
    const [startHour, startMinute] = shift.plannedStartTime.split(":").map((part) => Number(part));
    const onlyDay = shift.days.length === 1 ? shift.days[0] : null;
    const saved = await tx.shiftSchedule.create({
      data: {
        siteId: site.id,
        shiftName: shift.shiftName,
        dayOfWeek: onlyDay ?? null,
        recurrenceRule: shift.days.join(","),
        plannedStartTime: new Date(Date.UTC(1970, 0, 1, startHour, startMinute, 0)),
        expectedDurationMinutes: shift.expectedDurationMinutes,
        effectiveFrom: new Date(`${shift.effectiveFrom}T00:00:00.000Z`),
        effectiveTo: shift.effectiveTo === null ? null : new Date(`${shift.effectiveTo}T00:00:00.000Z`),
        status: "ACTIVE",
        createdByUserId: opened.userId,
      },
      select: { id: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "ShiftSchedule",
      entityId: saved.id,
      action: "SHIFT_SCHEDULE_CREATED",
      afterData: {
        siteId: site.id,
        shiftName: shift.shiftName,
        days: shift.days.join(","),
        plannedStartTime: shift.plannedStartTime,
        expectedDurationMinutes: shift.expectedDurationMinutes,
        effectiveFrom: shift.effectiveFrom,
        effectiveTo: shift.effectiveTo ?? "none",
        status: "ACTIVE",
      },
    });
    return {
      id: saved.id,
      siteId: site.id,
      shiftName: shift.shiftName,
      days: shift.days,
      plannedStartTime: shift.plannedStartTime,
      expectedDurationMinutes: shift.expectedDurationMinutes,
      effectiveFrom: shift.effectiveFrom,
      effectiveTo: shift.effectiveTo,
      status: "ACTIVE" as const,
    };
  });
  if (created === null) {
    return blocked ?? { error: "site" };
  }
  return { outcome: "created", shift: created };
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

function isCalendarDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
