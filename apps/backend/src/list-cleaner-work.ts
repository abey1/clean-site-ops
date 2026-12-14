import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const cleanerRoles = ["CLEANER"] as const;

export type CleanerAssignment = { id: string; siteName: string; shiftName: string; status: "ACTIVE" | "PAUSED" | "ENDED"; startDate: string };
export type CleanerAttendance = { id: string; siteName: string; status: "CHECKED_IN" | "CHECKED_OUT" };
export type CleanerSupply = { id: string; siteName: string; status: "SUBMITTED" | "UNDER_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "DECLINED" };
export type CleanerInspection = { id: string; siteName: string; itemLabel: string };
export type CleanerReport = { id: string; siteName: string; status: "RECEIVED" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED_INVALID" };

export type CleanerWork =
  | {
      outcome: "listed";
      assignments: CleanerAssignment[];
      attendance: CleanerAttendance[];
      supplyRequests: CleanerSupply[];
      inspectionResponses: CleanerInspection[];
      publicReports: CleanerReport[];
    }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/** The cleaner sees only their own assignments, attendance, supplies, inspection responses, and public reports. */
export async function listCleanerWork(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<CleanerWork> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), cleanerRoles);
  if ("error" in opened) return opened;
  let blocked: CleanerWork | null = null;
  const work = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const [assignments, attendance, supplyRequests, inspectionResponses, publicReports] = await Promise.all([
      tx.siteAssignment.findMany({
        where: { cleanerUserId: opened.userId, shiftSchedule: { site: { businessId: opened.businessId } } },
        orderBy: { startDate: "desc" },
        select: {
          id: true,
          startDate: true,
          assignmentStatus: true,
          shiftSchedule: { select: { shiftName: true, site: { select: { siteName: true } } } },
        },
      }),
      tx.attendance.findMany({
        where: { cleanerUserId: opened.userId, site: { businessId: opened.businessId } },
        orderBy: { checkedInAt: "desc" },
        select: { id: true, attendanceStatus: true, site: { select: { siteName: true } } },
      }),
      tx.supplyRequest.findMany({
        where: { businessId: opened.businessId, requestedByUserId: opened.userId },
        orderBy: { submittedAt: "desc" },
        select: { id: true, status: true, site: { select: { siteName: true } } },
      }),
      tx.inspectionResponse.findMany({
        where: { cleanerUserId: opened.userId, item: { inspection: { site: { businessId: opened.businessId } } } },
        orderBy: { respondedAt: "desc" },
        select: {
          id: true,
          item: {
            select: {
              templateItem: { select: { itemLabel: true } },
              inspection: { select: { site: { select: { siteName: true } } } },
            },
          },
        },
      }),
      tx.publicReport.findMany({
        where: { businessId: opened.businessId, assignedCleanerId: opened.userId },
        orderBy: { submittedAt: "desc" },
        select: { id: true, status: true, site: { select: { siteName: true } } },
      }),
    ]);
    return { assignments, attendance, supplyRequests, inspectionResponses, publicReports };
  });
  if (work === null) return blocked ?? { error: "business" };
  return {
    outcome: "listed",
    assignments: work.assignments.map((row) => ({
      id: row.id,
      siteName: row.shiftSchedule.site.siteName,
      shiftName: row.shiftSchedule.shiftName,
      status: row.assignmentStatus,
      startDate: row.startDate.toISOString().slice(0, 10),
    })),
    attendance: work.attendance.map((row) => ({ id: row.id, siteName: row.site.siteName, status: row.attendanceStatus })),
    supplyRequests: work.supplyRequests.map((row) => ({ id: row.id, siteName: row.site.siteName, status: row.status })),
    inspectionResponses: work.inspectionResponses.map((row) => ({
      id: row.id,
      siteName: row.item.inspection.site.siteName,
      itemLabel: row.item.templateItem.itemLabel,
    })),
    publicReports: work.publicReports.map((row) => ({ id: row.id, siteName: row.site.siteName, status: row.status })),
  };
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return null;
}
