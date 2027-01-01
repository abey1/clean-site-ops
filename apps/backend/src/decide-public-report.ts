import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const decideRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const terminalStatuses = ["RESOLVED", "DISMISSED_INVALID"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DecidePublicReportResult =
  | { outcome: "resolved" | "dismissed"; reportId: string }
  | { error: "session" | "forbidden" | "business" | "subscription" | "report" | "reason" | "closed" };

/**
 * The owner or the site supervisor resolves or dismisses a report.
 * Those statuses are final. Dismissal keeps the row and requires a reason.
 * The change is audited. There is no reopen status.
 */
export async function decidePublicReport(input: {
  sessionId: unknown;
  membershipId: unknown;
  reportId: unknown;
  decision: unknown;
  dismissalReason?: unknown;
  now?: Date;
}): Promise<DecidePublicReportResult> {
  const now = input.now ?? new Date();
  if (typeof input.reportId !== "string" || !uuidPattern.test(input.reportId)) {
    return { error: "report" };
  }
  if (input.decision !== "resolve" && input.decision !== "dismiss") {
    return { error: "report" };
  }
  const reason = input.decision === "dismiss" ? dismissalReason(input.dismissalReason) : null;
  if (input.decision === "dismiss" && reason === null) return { error: "reason" };
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, decideRoles);
  if ("error" in opened) return opened;
  let blocked: DecidePublicReportResult | null = null;
  const decided = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const report = await tx.publicReport.findFirst({
      where: {
        id: input.reportId as string,
        businessId: opened.businessId,
        ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
      },
      select: { id: true, status: true },
    });
    if (report === null) {
      blocked = { error: "report" };
      return null;
    }
    if (terminalStatuses.includes(report.status as (typeof terminalStatuses)[number])) {
      blocked = { error: "closed" };
      return null;
    }
    const nextStatus = input.decision === "resolve" ? "RESOLVED" : "DISMISSED_INVALID";
    const updated = await tx.publicReport.updateMany({
      where: {
        id: report.id,
        businessId: opened.businessId,
        status: { notIn: [...terminalStatuses] },
      },
      data: input.decision === "resolve"
        ? { status: "RESOLVED", resolvedByUserId: opened.userId, resolvedAt: now, statusChangedAt: now }
        : {
            status: "DISMISSED_INVALID",
            dismissedByUserId: opened.userId,
            dismissedAt: now,
            dismissalReason: reason,
            statusChangedAt: now,
          },
    });
    if (updated.count !== 1) {
      blocked = { error: "closed" };
      return null;
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "PublicReport",
      entityId: report.id,
      action: input.decision === "resolve" ? "PUBLIC_REPORT_RESOLVED" : "PUBLIC_REPORT_DISMISSED",
      beforeData: { status: report.status },
      afterData: { status: nextStatus },
      reason,
    });
    return { reportId: report.id, outcome: input.decision === "resolve" ? "resolved" as const : "dismissed" as const };
  });
  if (decided === null) return blocked ?? { error: "report" };
  return { outcome: decided.outcome, reportId: decided.reportId };
}

function dismissalReason(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > 2000) return null;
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
