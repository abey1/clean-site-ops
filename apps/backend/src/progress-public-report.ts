import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AssignedReport = {
  reportId: string;
  siteId: string;
  siteName: string;
  description: string;
  status: string;
  notes: string | null;
  submittedAt: string;
};

export type AssignedReports =
  | { outcome: "listed"; reports: AssignedReport[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type ReportProgress =
  | { outcome: "started"; reportId: string }
  | { error: "session" | "forbidden" | "report" | "closed" | "notes" | "subscription" | "business" };

/**
 * Reports assigned to the signed-in cleaner.
 * Another cleaner's work is not included.
 */
export async function listAssignedReports(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<AssignedReports> {
  const opened = await openCleaner(input.sessionId, input.membershipId, input.now ?? new Date());
  if ("error" in opened) return opened;
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) return { error: gate };
    const reports = await tx.publicReport.findMany({
      where: { businessId: opened.businessId, assignedCleanerId: opened.userId },
      select: {
        id: true,
        description: true,
        status: true,
        resolutionNotes: true,
        submittedAt: true,
        siteId: true,
        site: { select: { siteName: true } },
      },
      orderBy: { submittedAt: "desc" },
    });
    return {
      outcome: "listed" as const,
      reports: reports.map((report) => ({
        reportId: report.id,
        siteId: report.siteId,
        siteName: report.site.siteName,
        description: report.description,
        status: report.status,
        notes: report.resolutionNotes,
        submittedAt: report.submittedAt.toISOString(),
      })),
    };
  });
}

/**
 * The assigned cleaner starts the report and can record completion notes.
 * The cleaner cannot dismiss it. Notes stay on the existing notes column.
 */
export async function startAssignedReport(input: {
  sessionId: unknown;
  membershipId: unknown;
  reportId: unknown;
  notes?: unknown;
  now?: Date;
}): Promise<ReportProgress> {
  const now = input.now ?? new Date();
  const reportId = input.reportId;
  if (typeof reportId !== "string" || !uuidPattern.test(reportId)) return { error: "report" };
  const notes = completionNotes(input.notes);
  if (notes === "invalid") return { error: "notes" };
  const opened = await openCleaner(input.sessionId, input.membershipId, now);
  if ("error" in opened) return opened;
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) return { error: gate };
    const report = await tx.publicReport.findFirst({
      where: { id: reportId, businessId: opened.businessId, assignedCleanerId: opened.userId },
      select: { id: true, status: true, resolutionNotes: true },
    });
    if (report === null) return { error: "report" };
    if (report.status === "RESOLVED" || report.status === "DISMISSED_INVALID") return { error: "closed" };
    const previous = report.status;
    await tx.publicReport.update({
      where: { id: report.id },
      data: {
        status: "IN_PROGRESS",
        statusChangedAt: now,
        resolutionNotes: notes,
      },
    });
    if (previous !== "IN_PROGRESS") {
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "PublicReport",
        entityId: report.id,
        action: "PUBLIC_REPORT_STARTED",
        beforeData: { status: previous },
        afterData: { status: "IN_PROGRESS" },
        reason: notes,
      });
    }
    return { outcome: "started" as const, reportId: report.id };
  });
}

async function openCleaner(sessionId: unknown, membershipId: unknown, now: Date) {
  const opened = await openInviteMembership(sessionId, membershipId, now, ["CLEANER"]);
  if ("error" in opened) return opened;
  return opened;
}

function completionNotes(value: unknown): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > 2000) return "invalid";
  return trimmed;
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
