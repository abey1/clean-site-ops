import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const assignRoles = ["SUPERVISOR"] as const;
const terminalStatuses = ["RESOLVED", "DISMISSED_INVALID"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SiteCleaner = { id: string; name: string };

export type AssignPublicReportResult =
  | { outcome: "assigned"; reportId: string; cleanerName: string }
  | { error: "session" | "forbidden" | "business" | "subscription" | "report" | "cleaner" | "closed" };

/**
 * The site supervisor sets the report's cleaner to someone assigned to that site.
 * The report status stays unchanged. The owner does not assign the cleaner.
 */
export async function assignPublicReport(input: {
  sessionId: unknown;
  membershipId: unknown;
  reportId: unknown;
  cleanerUserId: unknown;
  now?: Date;
}): Promise<AssignPublicReportResult> {
  const now = input.now ?? new Date();
  if (typeof input.reportId !== "string" || !uuidPattern.test(input.reportId)) {
    return { error: "report" };
  }
  if (typeof input.cleanerUserId !== "string" || !uuidPattern.test(input.cleanerUserId)) {
    return { error: "cleaner" };
  }
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, assignRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: AssignPublicReportResult | null = null;
  const assigned = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const report = await tx.publicReport.findFirst({
      where: {
        id: input.reportId as string,
        businessId: opened.businessId,
        site: { supervisorId: opened.userId },
      },
      select: {
        id: true,
        siteId: true,
        status: true,
        site: { select: { timezone: true } },
      },
    });
    if (report === null) {
      blocked = { error: "report" };
      return null;
    }
    if (terminalStatuses.includes(report.status as (typeof terminalStatuses)[number])) {
      blocked = { error: "closed" };
      return null;
    }
    const cleaners = await cleanersAssignedToSites(
      tx,
      opened.businessId,
      new Map([[report.siteId, report.site.timezone]]),
      now,
    );
    const cleaner = (cleaners.get(report.siteId) ?? []).find((choice) => choice.id === input.cleanerUserId);
    if (cleaner === undefined) {
      blocked = { error: "cleaner" };
      return null;
    }
    const updated = await tx.publicReport.updateMany({
      where: {
        id: report.id,
        businessId: opened.businessId,
        status: { notIn: [...terminalStatuses] },
      },
      data: { assignedCleanerId: cleaner.id },
    });
    if (updated.count !== 1) {
      blocked = { error: "closed" };
      return null;
    }
    return { reportId: report.id, cleanerName: cleaner.name };
  });
  if (assigned === null) {
    return blocked ?? { error: "report" };
  }
  return { outcome: "assigned", reportId: assigned.reportId, cleanerName: assigned.cleanerName };
}

/**
 * Cleaners with a current assignment on each site.
 * An ended or paused assignment does not count, and a deactivated cleaner does not count.
 */
export async function cleanersAssignedToSites(
  tx: Prisma.TransactionClient,
  businessId: string,
  siteTimezones: Map<string, string>,
  now: Date,
): Promise<Map<string, SiteCleaner[]>> {
  const result = new Map<string, SiteCleaner[]>();
  const siteIds = [...siteTimezones.keys()];
  if (siteIds.length === 0) return result;
  const assignments = await tx.siteAssignment.findMany({
    where: {
      assignmentStatus: "ACTIVE",
      shiftSchedule: { siteId: { in: siteIds } },
    },
    select: {
      cleanerUserId: true,
      startDate: true,
      endDate: true,
      cleaner: { select: { name: true } },
      shiftSchedule: { select: { siteId: true } },
    },
  });
  const candidates = new Map<string, Map<string, string>>();
  for (const assignment of assignments) {
    const siteId = assignment.shiftSchedule.siteId;
    const timezone = siteTimezones.get(siteId);
    if (timezone === undefined) continue;
    const today = calendarDate(now, timezone);
    if (utcDate(assignment.startDate) > today) continue;
    if (assignment.endDate !== null && utcDate(assignment.endDate) < today) continue;
    const siteCleaners = candidates.get(siteId) ?? new Map<string, string>();
    siteCleaners.set(assignment.cleanerUserId, assignment.cleaner.name);
    candidates.set(siteId, siteCleaners);
  }
  const cleanerIds = [...new Set([...candidates.values()].flatMap((siteCleaners) => [...siteCleaners.keys()]))];
  if (cleanerIds.length === 0) return result;
  const active = await tx.userRole.findMany({
    where: {
      businessId,
      role: "CLEANER",
      deactivatedAt: null,
      userId: { in: cleanerIds },
    },
    select: { userId: true },
  });
  const activeIds = new Set(active.map((role) => role.userId));
  for (const [siteId, siteCleaners] of candidates) {
    const choices = [...siteCleaners.entries()]
      .filter(([id]) => activeIds.has(id))
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
    result.set(siteId, choices);
  }
  return result;
}

function calendarDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { status: true },
  });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false }
    : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}
