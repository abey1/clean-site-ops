import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ActivateShiftScheduleResult =
  | { outcome: "activated"; shift: { id: string; siteId: string; status: "ACTIVE" } }
  | {
      error:
        | "session"
        | "forbidden"
        | "business"
        | "subscription"
        | "schedule"
        | "inactive"
        | "active"
        | "ended";
    };

/**
 * Restore one CANCELLED shift to ACTIVE.
 * An owner can activate any shift in the signed-in business.
 * A supervisor can activate a shift on a site assigned to that supervisor.
 * The shift id, dates, assignments, and attendance stay as they were.
 */
export async function activateShiftSchedule(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  scheduleId: unknown;
  now?: Date;
}): Promise<ActivateShiftScheduleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (
    typeof input.siteId !== "string" ||
    !uuidPattern.test(input.siteId) ||
    typeof input.scheduleId !== "string" ||
    !uuidPattern.test(input.scheduleId)
  ) {
    return { error: "schedule" };
  }
  const siteId = input.siteId;
  const scheduleId = input.scheduleId;
  let blocked: ActivateShiftScheduleResult | null = null;
  const activated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { status: true },
    });
    if (business === null || business.status !== "ACTIVE") {
      blocked = { error: "business" };
      return false;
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
      return false;
    }
    const current = await tx.shiftSchedule.findFirst({
      where: { id: scheduleId, siteId },
      select: {
        id: true,
        siteId: true,
        status: true,
        effectiveTo: true,
        site: { select: { businessId: true, status: true, supervisorId: true, timezone: true } },
      },
    });
    if (
      current === null ||
      current.site.businessId !== opened.businessId ||
      (opened.role === "SUPERVISOR" && current.site.supervisorId !== opened.userId)
    ) {
      blocked = { error: "schedule" };
      return false;
    }
    if (current.site.status === "INACTIVE") {
      blocked = { error: "inactive" };
      return false;
    }
    if (current.status !== "CANCELLED") {
      blocked = { error: "active" };
      return false;
    }
    const today = calendarDate(now, current.site.timezone);
    const currentEnd = current.effectiveTo === null ? null : formatDate(current.effectiveTo);
    if (currentEnd !== null && currentEnd < today) {
      blocked = { error: "ended" };
      return false;
    }
    const marked = await tx.shiftSchedule.updateMany({
      where: { id: current.id, siteId: current.siteId, status: "CANCELLED" },
      data: { status: "ACTIVE" },
    });
    if (marked.count !== 1) {
      blocked = { error: "active" };
      return false;
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "ShiftSchedule",
      entityId: current.id,
      action: "SHIFT_SCHEDULE_ACTIVATED",
      beforeData: { status: "CANCELLED" },
      afterData: { status: "ACTIVE" },
    });
    return true;
  });
  if (!activated) {
    return blocked ?? { error: "schedule" };
  }
  return { outcome: "activated", shift: { id: scheduleId, siteId, status: "ACTIVE" } };
}

function calendarDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}
