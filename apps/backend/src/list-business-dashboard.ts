import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER"] as const;
const supervisorRoles = ["SUPERVISOR"] as const;

const openSupply = ["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED"] as const;
const openReports = ["RECEIVED", "IN_PROGRESS"] as const;
const labelRank = { ACTIVE: 4, DAMAGED: 3, PENDING: 2, RETIRED: 1 } as const;

export type DashboardQrLabel = keyof typeof labelRank | "none";

export type DashboardSite = {
  siteId: string;
  siteName: string;
  checkedIn: number;
  attendanceRecorded: boolean;
  supplyOpen: number;
  supplyRecorded: boolean;
  faultsOpen: number;
  faultsRecorded: boolean;
  inspectionIssues: number;
  inspectionsRecorded: boolean;
  publicReportsOpen: number;
  publicReportsRecorded: boolean;
  qrLabel: DashboardQrLabel;
  qrReplacementPending: boolean;
  qrReplacementRecorded: boolean;
};

export type BusinessDashboard =
  | { outcome: "listed"; sites: DashboardSite[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/** The owner reads operational records for every site in the business. */
export async function listBusinessDashboard(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<BusinessDashboard> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), ownerRoles);
  if ("error" in opened) return opened;
  let blocked: BusinessDashboard | null = null;
  const sites = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return readSites(tx, opened.businessId);
  });
  if (sites === null) return blocked ?? { error: "business" };
  return { outcome: "listed", sites };
}

/** The supervisor reads the same operational records for sites they are responsible for. */
export async function listAssignedDashboard(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<BusinessDashboard> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), supervisorRoles);
  if ("error" in opened) return opened;
  let blocked: BusinessDashboard | null = null;
  const sites = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return readSites(tx, opened.businessId, opened.userId);
  });
  if (sites === null) return blocked ?? { error: "business" };
  return { outcome: "listed", sites };
}

async function readSites(tx: Prisma.TransactionClient, businessId: string, supervisorUserId?: string): Promise<DashboardSite[]> {
  const sites = await tx.site.findMany({
    where: { businessId, ...(supervisorUserId === undefined ? {} : { supervisorId: supervisorUserId }) },
    select: { id: true, siteName: true },
    orderBy: { siteName: "asc" },
  });
  if (sites.length === 0) return [];
  const siteIds = sites.map((site) => site.id);
  const [
    checkedInRows,
    attendanceRows,
    supplyOpenRows,
    supplyRows,
    faultsOpenRows,
    faultRows,
    inspectionIssueRows,
    inspectionRows,
    publicReportOpenRows,
    publicReportRows,
    labels,
    replacements,
  ] = await Promise.all([
    tx.attendance.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, attendanceStatus: "CHECKED_IN" }, _count: { _all: true } }),
    tx.attendance.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds } }, _count: { _all: true } }),
    tx.supplyRequest.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, status: { in: [...openSupply] } }, _count: { _all: true } }),
    tx.supplyRequest.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds } }, _count: { _all: true } }),
    tx.equipmentFault.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, status: "PENDING" }, _count: { _all: true } }),
    tx.equipmentFault.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds } }, _count: { _all: true } }),
    tx.inspection.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, status: { not: "COMPLETED" } }, _count: { _all: true } }),
    tx.inspection.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds } }, _count: { _all: true } }),
    tx.publicReport.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, status: { in: [...openReports] } }, _count: { _all: true } }),
    tx.publicReport.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds } }, _count: { _all: true } }),
    tx.qRLabel.findMany({ where: { siteId: { in: siteIds } }, select: { siteId: true, labelStatus: true } }),
    tx.qRReplacement.findMany({ where: { siteId: { in: siteIds } }, select: { siteId: true, replacementStatus: true } }),
  ]);
  const checkedIn = tally(checkedInRows);
  const attendance = tally(attendanceRows);
  const supplyOpen = tally(supplyOpenRows);
  const supply = tally(supplyRows);
  const faultsOpen = tally(faultsOpenRows);
  const faults = tally(faultRows);
  const inspectionIssues = tally(inspectionIssueRows);
  const inspections = tally(inspectionRows);
  const publicReportsOpen = tally(publicReportOpenRows);
  const publicReports = tally(publicReportRows);
  const labelBySite = new Map<string, DashboardQrLabel>();
  for (const label of labels) {
    const current = labelBySite.get(label.siteId) ?? "none";
    if (current === "none" || labelRank[label.labelStatus] > labelRank[current]) labelBySite.set(label.siteId, label.labelStatus);
  }
  const replacementPending = new Set(replacements.filter((row) => row.replacementStatus === "PENDING").map((row) => row.siteId));
  const replacementRecorded = new Set(replacements.map((row) => row.siteId));
  return sites.flatMap((site) => {
    const row: DashboardSite = {
      siteId: site.id,
      siteName: site.siteName,
      checkedIn: checkedIn.get(site.id) ?? 0,
      attendanceRecorded: (attendance.get(site.id) ?? 0) > 0,
      supplyOpen: supplyOpen.get(site.id) ?? 0,
      supplyRecorded: (supply.get(site.id) ?? 0) > 0,
      faultsOpen: faultsOpen.get(site.id) ?? 0,
      faultsRecorded: (faults.get(site.id) ?? 0) > 0,
      inspectionIssues: inspectionIssues.get(site.id) ?? 0,
      inspectionsRecorded: (inspections.get(site.id) ?? 0) > 0,
      publicReportsOpen: publicReportsOpen.get(site.id) ?? 0,
      publicReportsRecorded: (publicReports.get(site.id) ?? 0) > 0,
      qrLabel: labelBySite.get(site.id) ?? "none",
      qrReplacementPending: replacementPending.has(site.id),
      qrReplacementRecorded: replacementRecorded.has(site.id),
    };
    return hasRecord(row) ? [row] : [];
  });
}

function hasRecord(row: DashboardSite): boolean {
  return (
    row.attendanceRecorded ||
    row.supplyRecorded ||
    row.faultsRecorded ||
    row.inspectionsRecorded ||
    row.publicReportsRecorded ||
    row.qrLabel !== "none" ||
    row.qrReplacementRecorded
  );
}

function tally(rows: ReadonlyArray<{ siteId: string; _count: { _all: number } }>): Map<string, number> {
  return new Map(rows.map((row) => [row.siteId, row._count._all]));
}

async function operationalGate(tx: Prisma.TransactionClient, businessId: string): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true } });
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return "subscription";
  return null;
}
