import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const cleanerRoles = ["CLEANER"] as const;

export type CheckOutAttendanceResult =
  | {
      outcome: "checked-out";
      attendance: {
        id: string;
        siteName: string;
        siteCode: string;
        shiftName: string | null;
        checkedInAt: string;
        checkedOutAt: string;
        expectedDurationMinutes: number;
        recordedDurationMinutes: number;
      };
    }
  | { error: "session" | "forbidden" | "business" | "subscription" | "none" };

/**
 * Check the cleaner out of their open attendance.
 * No site code is required. The server records the time and the elapsed minutes.
 */
export async function checkOutAttendance(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<CheckOutAttendanceResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: CheckOutAttendanceResult | null = null;
  const checkedOut = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const open = await tx.attendance.findFirst({
      where: { cleanerUserId: opened.userId, attendanceStatus: "CHECKED_IN" },
      select: {
        id: true,
        checkedInAt: true,
        expectedDurationMinutes: true,
        site: { select: { siteName: true, siteCode: true } },
        shiftSchedule: { select: { shiftName: true } },
      },
    });
    if (open === null) {
      blocked = { error: "none" };
      return null;
    }
    const recordedDurationMinutes = elapsedMinutes(open.checkedInAt, now);
    const saved = await tx.attendance.updateMany({
      where: { id: open.id, attendanceStatus: "CHECKED_IN" },
      data: {
        attendanceStatus: "CHECKED_OUT",
        checkedOutAt: now,
        recordedDurationMinutes,
      },
    });
    if (saved.count !== 1) {
      blocked = { error: "none" };
      return null;
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Attendance",
      entityId: open.id,
      action: "ATTENDANCE_CHECKED_OUT",
      afterData: {
        checkedOutAt: now.toISOString(),
        recordedDurationMinutes,
        attendanceStatus: "CHECKED_OUT",
      },
    });
    return {
      id: open.id,
      siteName: open.site.siteName,
      siteCode: open.site.siteCode,
      shiftName: open.shiftSchedule?.shiftName ?? null,
      checkedInAt: open.checkedInAt.toISOString(),
      checkedOutAt: now.toISOString(),
      expectedDurationMinutes: open.expectedDurationMinutes,
      recordedDurationMinutes,
    };
  });
  if (checkedOut === null) {
    return blocked ?? { error: "none" };
  }
  return { outcome: "checked-out", attendance: checkedOut };
}

function elapsedMinutes(checkedInAt: Date, checkedOutAt: Date): number {
  const elapsed = checkedOutAt.getTime() - checkedInAt.getTime();
  if (elapsed <= 0) return 0;
  return Math.floor(elapsed / 60_000);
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
