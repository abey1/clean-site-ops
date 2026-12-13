import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { hashAccountToken } from "./account-token.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const supervisorRoles = ["SUPERVISOR"] as const;

export type StartedInspection =
  | { outcome: "started"; inspectionId: string; siteName: string; templateName: string }
  | { error: "session" | "forbidden" | "label" | "site" | "template" | "subscription" | "business" };

/**
 * Start an inspection from the active shared site code.
 * There is no appointment. The inspection keeps the active template version.
 */
export async function startInspection(input: {
  sessionId: unknown;
  membershipId: unknown;
  token: unknown;
  now?: Date;
}): Promise<StartedInspection> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  if (typeof input.token !== "string" || input.token.trim() === "") return { error: "label" };
  const tokenHash = hashAccountToken(input.token.trim());
  let blocked: StartedInspection | null = null;
  const started = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const label = await tx.qRLabel.findFirst({
      where: {
        tokenHash,
        labelStatus: "ACTIVE",
        site: { businessId: opened.businessId, status: { not: "INACTIVE" } },
      },
      select: { id: true, siteId: true, site: { select: { siteName: true, supervisorId: true } } },
    });
    if (label === null) {
      blocked = { error: "label" };
      return null;
    }
    if (label.site.supervisorId !== opened.userId) {
      blocked = { error: "site" };
      return null;
    }
    const template = await tx.inspectionTemplate.findFirst({
      where: { siteId: label.siteId, isActive: true },
      select: { id: true, templateName: true },
    });
    if (template === null) {
      blocked = { error: "template" };
      return null;
    }
    const created = await tx.inspection.create({
      data: {
        siteId: label.siteId,
        templateId: template.id,
        supervisorId: opened.userId,
        qrLabelId: label.id,
        scannedAt: now,
        startedAt: now,
        status: "IN_PROGRESS",
      },
      select: { id: true },
    });
    return { inspectionId: created.id, siteName: label.site.siteName, templateName: template.templateName };
  });
  if (started === null) return blocked ?? { error: "label" };
  return { outcome: "started", ...started };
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
