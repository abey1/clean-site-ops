import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { cleanersAssignedToSites, type SiteCleaner } from "./assign-public-report.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const listRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

export type PublicReportRow = {
  id: string;
  siteName: string;
  reportType: "CLEANING_ATTENTION" | "CLEANING_RELATED_HAZARD";
  description: string;
  locationDetail: string | null;
  reporterName: string | null;
  reporterEmail: string | null;
  reporterPhone: string | null;
  submittedAt: string;
  status: "RECEIVED" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED_INVALID";
  assignedCleanerName: string | null;
  assignedCleanerId: string | null;
  cleaners: SiteCleaner[];
};

export type ListPublicReportsResult =
  | { outcome: "listed"; reports: PublicReportRow[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * The owner sees public reports for the business.
 * The site supervisor sees reports for that site.
 * A receptionist does not have a report queue.
 */
export async function listPublicReports(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListPublicReportsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, listRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListPublicReportsResult | null = null;
  const rows = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    await routeReportSupervisors(tx, opened);
    const found = await tx.publicReport.findMany({
      where: opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST"
        ? { businessId: opened.businessId }
        : { businessId: opened.businessId, site: { supervisorId: opened.userId } },
      orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        siteId: true,
        reportType: true,
        description: true,
        locationDetail: true,
        reporterName: true,
        reporterEmail: true,
        reporterPhone: true,
        submittedAt: true,
        status: true,
        assignedCleanerId: true,
        assignedCleaner: { select: { name: true } },
        site: { select: { siteName: true, timezone: true } },
      },
    });
    const siteTimezones = new Map(found.map((row) => [row.siteId, row.site.timezone]));
    const cleaners = opened.role === "SUPERVISOR"
      ? await cleanersAssignedToSites(tx, opened.businessId, siteTimezones, now)
      : new Map<string, SiteCleaner[]>();
    return { found, cleaners };
  });
  if (rows === null) {
    return blocked ?? { error: "business" };
  }
  return {
    outcome: "listed",
    reports: rows.found.map((row) => ({
      id: row.id,
      siteName: row.site.siteName,
      reportType: row.reportType,
      description: row.description,
      locationDetail: row.locationDetail,
      reporterName: row.reporterName,
      reporterEmail: row.reporterEmail,
      reporterPhone: row.reporterPhone,
      submittedAt: row.submittedAt.toISOString(),
      status: row.status,
      assignedCleanerName: row.assignedCleaner?.name ?? null,
      assignedCleanerId: row.assignedCleanerId,
      cleaners: rows.cleaners.get(row.siteId) ?? [],
    })),
  };
}

/**
 * The report supervisor is the site supervisor at the time staff load the queue.
 * A caller cannot choose a different supervisor.
 */
async function routeReportSupervisors(
  tx: Prisma.TransactionClient,
  opened: { businessId: string; userId: string; role: string },
): Promise<void> {
  if (opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST") {
    await tx.$executeRaw`
      UPDATE "PublicReport" AS report
      SET "supervisorId" = site."supervisorId",
          "updatedAt" = now()
      FROM "Site" AS site
      WHERE report."siteId" = site.id
        AND report."businessId" = site."businessId"
        AND report."businessId" = ${opened.businessId}::uuid
        AND report."supervisorId" IS DISTINCT FROM site."supervisorId"
    `;
    return;
  }
  await tx.$executeRaw`
    UPDATE "PublicReport" AS report
    SET "supervisorId" = site."supervisorId",
        "updatedAt" = now()
    FROM "Site" AS site
    WHERE report."siteId" = site.id
      AND report."businessId" = site."businessId"
      AND report."businessId" = ${opened.businessId}::uuid
      AND site."supervisorId" = ${opened.userId}::uuid
      AND report."supervisorId" IS DISTINCT FROM site."supervisorId"
  `;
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
