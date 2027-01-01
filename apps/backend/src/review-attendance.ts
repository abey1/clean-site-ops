import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const reviewRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

export type AttendanceReviewRow = {
  id: string;
  siteId: string;
  siteName: string;
  cleanerUserId: string;
  cleanerName: string;
  cleanerEmail: string;
  shiftName: string | null;
  checkedInAt: string;
  checkedOutAt: string | null;
  expectedFinishAt: string;
  expectedDurationMinutes: number;
  recordedDurationMinutes: number | null;
  reminderSentAt: string | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};

export type ReviewAttendanceResult =
  | { outcome: "listed"; attendance: AttendanceReviewRow[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * The owner sees attendance for the business.
 * An assigned supervisor sees attendance for their sites only.
 * The list shows times, durations, the site, the cleaner, and whether a checkout reminder was sent.
 * There is no timesheet approval.
 */
export async function reviewAttendance(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ReviewAttendanceResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, reviewRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ReviewAttendanceResult | null = null;
  const rows = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.attendance.findMany({
      where: opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST"
        ? { site: { businessId: opened.businessId } }
        : { site: { businessId: opened.businessId, supervisorId: opened.userId } },
      orderBy: [{ checkedInAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        checkedInAt: true,
        checkedOutAt: true,
        expectedDurationMinutes: true,
        recordedDurationMinutes: true,
        reminderSentAt: true,
        attendanceStatus: true,
        siteId: true,
        cleanerUserId: true,
        expectedFinishAt: true,
        site: { select: { siteName: true } },
        cleaner: { select: { name: true, email: true } },
        shiftSchedule: { select: { shiftName: true } },
      },
    });
  });
  if (rows === null) {
    return blocked ?? { error: "business" };
  }
  return {
    outcome: "listed",
    attendance: rows.map((row) => ({
      id: row.id,
      siteId: row.siteId,
      siteName: row.site.siteName,
      cleanerUserId: row.cleanerUserId,
      cleanerName: row.cleaner.name,
      cleanerEmail: row.cleaner.email,
      shiftName: row.shiftSchedule?.shiftName ?? null,
      checkedInAt: row.checkedInAt.toISOString(),
      checkedOutAt: row.checkedOutAt?.toISOString() ?? null,
      expectedFinishAt: row.expectedFinishAt.toISOString(),
      expectedDurationMinutes: row.expectedDurationMinutes,
      recordedDurationMinutes: row.recordedDurationMinutes,
      reminderSentAt: row.reminderSentAt?.toISOString() ?? null,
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
