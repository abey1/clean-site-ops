import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EndShiftAssignmentResult =
  | { outcome: "ended" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "assignment" | "ended" };

/**
 * Mark one shift assignment ENDED and keep the row.
 * An owner can end an assignment in the signed-in business.
 * A supervisor can end an assignment on a site assigned to that supervisor.
 * Conversation membership is left as it is.
 */
export async function endShiftAssignment(input: {
  sessionId: unknown;
  membershipId: unknown;
  assignmentId: unknown;
  now?: Date;
}): Promise<EndShiftAssignmentResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.assignmentId !== "string" || !uuidPattern.test(input.assignmentId)) {
    return { error: "assignment" };
  }
  const assignmentId = input.assignmentId;
  let blocked: EndShiftAssignmentResult | null = null;
  const ended = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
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
    const current = await tx.siteAssignment.findFirst({
      where: { id: assignmentId },
      select: {
        id: true,
        shiftScheduleId: true,
        assignmentStatus: true,
        endDate: true,
        shiftSchedule: {
          select: {
            site: { select: { businessId: true, status: true, supervisorId: true, timezone: true } },
          },
        },
      },
    });
    if (
      current === null ||
      current.shiftSchedule.site.businessId !== opened.businessId ||
      current.shiftSchedule.site.status === "INACTIVE" ||
      (opened.role === "SUPERVISOR" && current.shiftSchedule.site.supervisorId !== opened.userId)
    ) {
      blocked = { error: "assignment" };
      return false;
    }
    if (current.assignmentStatus === "ENDED") {
      blocked = { error: "ended" };
      return false;
    }
    const endDate = current.endDate === null
      ? new Date(`${calendarDate(now, current.shiftSchedule.site.timezone)}T00:00:00.000Z`)
      : current.endDate;
    const marked = await tx.siteAssignment.updateMany({
      where: { id: current.id, shiftScheduleId: current.shiftScheduleId, assignmentStatus: { not: "ENDED" } },
      data: { assignmentStatus: "ENDED", endDate },
    });
    if (marked.count !== 1) {
      throw new Error("The assignment could not be ended.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "SiteAssignment",
      entityId: current.id,
      action: "SITE_ASSIGNMENT_ENDED",
      beforeData: {
        assignmentStatus: current.assignmentStatus,
        endDate: current.endDate === null ? "none" : formatDate(current.endDate),
      },
      afterData: {
        assignmentStatus: "ENDED",
        endDate: formatDate(endDate),
      },
    });
    return true;
  });
  if (!ended) {
    return blocked ?? { error: "assignment" };
  }
  return { outcome: "ended" };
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
