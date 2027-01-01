import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UpdateShiftAssignmentStatusResult =
  | { outcome: "updated"; assignmentStatus: "ACTIVE" | "PAUSED" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "assignment" | "ended" | "details" };

/**
 * Switch a visible assignment between ACTIVE and PAUSED.
 * ENDED assignments stay ended and cannot be toggled.
 * An owner can update an assignment in the signed-in business.
 * A supervisor can update an assignment on a site assigned to that supervisor.
 */
export async function updateShiftAssignmentStatus(input: {
  sessionId: unknown;
  membershipId: unknown;
  assignmentId: unknown;
  assignmentStatus: unknown;
  now?: Date;
}): Promise<UpdateShiftAssignmentStatusResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.assignmentId !== "string" || !uuidPattern.test(input.assignmentId)) {
    return { error: "assignment" };
  }
  if (input.assignmentStatus !== "ACTIVE" && input.assignmentStatus !== "PAUSED") {
    return { error: "details" };
  }
  const assignmentId = input.assignmentId;
  const nextStatus = input.assignmentStatus;
  let blocked: UpdateShiftAssignmentStatusResult | null = null;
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
        shiftSchedule: {
          select: {
            site: { select: { businessId: true, status: true, supervisorId: true } },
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
    if (current.assignmentStatus === nextStatus) {
      return true;
    }
    const marked = await tx.siteAssignment.updateMany({
      where: {
        id: current.id,
        shiftScheduleId: current.shiftScheduleId,
        assignmentStatus: { in: ["ACTIVE", "PAUSED"] },
      },
      data: { assignmentStatus: nextStatus },
    });
    if (marked.count !== 1) {
      throw new Error("The assignment status could not be updated.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "SiteAssignment",
      entityId: current.id,
      action: "SITE_ASSIGNMENT_STATUS_UPDATED",
      beforeData: { assignmentStatus: current.assignmentStatus },
      afterData: { assignmentStatus: nextStatus },
    });
    return true;
  });
  if (!updated) {
    return blocked ?? { error: "assignment" };
  }
  return { outcome: "updated", assignmentStatus: nextStatus };
}
