import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DeactivateSiteResult =
  | { outcome: "deactivated" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "inactive" };

/**
 * Mark one site INACTIVE.
 * An owner can deactivate any site in the signed-in business.
 * A supervisor can deactivate a site assigned to that supervisor.
 * The site row stays, and attendance, inspections, and other history stay with it.
 */
export async function deactivateSite(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  now?: Date;
}): Promise<DeactivateSiteResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) {
    return { error: "site" };
  }
  const siteId = input.siteId;
  let blocked: DeactivateSiteResult | null = null;
  const deactivated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { status: true },
    });
    if (business === null || business.status !== "ACTIVE") {
      blocked = { error: "business" };
      return false;
    }
    const subscription = await tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { status: true, plan: true },
    });
    const entitlement = subscription === null
      ? { operationalAccess: false }
      : evaluateSubscriptionEntitlement(subscription);
    if (!entitlement.operationalAccess) {
      blocked = { error: "subscription" };
      return false;
    }
    const current = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId },
      select: { id: true, status: true, supervisorId: true },
    });
    if (
      current === null ||
      (opened.role === "SUPERVISOR" && current.supervisorId !== opened.userId)
    ) {
      blocked = { error: "site" };
      return false;
    }
    if (current.status === "INACTIVE") {
      blocked = { error: "inactive" };
      return false;
    }
    const marked = await tx.site.updateMany({
      where: { id: current.id, businessId: opened.businessId, status: { not: "INACTIVE" } },
      data: { status: "INACTIVE" },
    });
    if (marked.count !== 1) {
      throw new Error("The site could not be deactivated.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Site",
      entityId: current.id,
      action: "SITE_DEACTIVATED",
      beforeData: { status: current.status },
      afterData: { status: "INACTIVE" },
    });
    return true;
  });
  if (!deactivated) {
    return blocked ?? { error: "site" };
  }
  return { outcome: "deactivated" };
}
