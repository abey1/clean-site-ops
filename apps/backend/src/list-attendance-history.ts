import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const cleanerRoles = ["CLEANER"] as const;

export type AttendanceHistoryRow = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  timezone: string;
  shiftName: string | null;
  checkedInAt: string;
  expectedFinishAt: string;
  checkedOutAt: string | null;
  expectedDurationMinutes: number;
  recordedDurationMinutes: number | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};

export type ListAttendanceHistoryResult =
  | { outcome: "listed"; attendance: AttendanceHistoryRow[]; serverNow: string }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * The signed-in cleaner sees their own attendance, including the actual times and durations.
 * Another cleaner's rows are not included.
 */
export async function listAttendanceHistory(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListAttendanceHistoryResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, cleanerRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListAttendanceHistoryResult | null = null;
  const rows = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.attendance.findMany({
      where: { cleanerUserId: opened.userId },
      orderBy: [{ checkedInAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        checkedInAt: true,
        checkedOutAt: true,
        siteId: true,
        expectedDurationMinutes: true,
        expectedFinishAt: true,
        recordedDurationMinutes: true,
        attendanceStatus: true,
        site: { select: { siteName: true, siteCode: true, timezone: true } },
        shiftSchedule: { select: { shiftName: true } },
      },
    });
  });
  if (rows === null) {
    return blocked ?? { error: "business" };
  }
  return {
    outcome: "listed",
    serverNow: now.toISOString(),
    attendance: rows.map((row) => ({
      id: row.id,
      siteId: row.siteId,
      siteName: row.site.siteName,
      siteCode: row.site.siteCode,
      timezone: row.site.timezone,
      shiftName: row.shiftSchedule?.shiftName ?? null,
      checkedInAt: row.checkedInAt.toISOString(),
      expectedFinishAt: row.expectedFinishAt.toISOString(),
      checkedOutAt: row.checkedOutAt?.toISOString() ?? null,
      expectedDurationMinutes: row.expectedDurationMinutes,
      recordedDurationMinutes: row.recordedDurationMinutes,
      attendanceStatus: row.attendanceStatus,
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
