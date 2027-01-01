import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CancelShiftScheduleResult =
  | { outcome: "cancelled" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "schedule" | "cancelled" };

/**
 * Mark one shift CANCELLED.
 * An owner can cancel any shift in the signed-in business.
 * A supervisor can cancel a shift on a site assigned to that supervisor.
 * The shift row stays, and attendance already recorded stays with it.
 */
export async function cancelShiftSchedule(input: {
  sessionId: unknown;
  membershipId: unknown;
  scheduleId: unknown;
  now?: Date;
}): Promise<CancelShiftScheduleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.scheduleId !== "string" || !uuidPattern.test(input.scheduleId)) {
    return { error: "schedule" };
  }
  const scheduleId = input.scheduleId;
  let blocked: CancelShiftScheduleResult | null = null;
  const cancelled = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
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
      where: { id: scheduleId },
      select: {
        id: true,
        siteId: true,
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
      return false;
    }
    if (current.status === "CANCELLED") {
      blocked = { error: "cancelled" };
      return false;
    }
    const marked = await tx.shiftSchedule.updateMany({
      where: { id: current.id, siteId: current.siteId, status: { not: "CANCELLED" } },
      data: { status: "CANCELLED" },
    });
    if (marked.count !== 1) {
      throw new Error("The shift could not be cancelled.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "ShiftSchedule",
      entityId: current.id,
      action: "SHIFT_SCHEDULE_CANCELLED",
      beforeData: { status: current.status },
      afterData: { status: "CANCELLED" },
    });
    return true;
  });
  if (!cancelled) {
    return blocked ?? { error: "schedule" };
  }
  return { outcome: "cancelled" };
}
