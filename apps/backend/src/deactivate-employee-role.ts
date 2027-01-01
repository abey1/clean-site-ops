import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ownerRole = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

export type DeactivateEmployeeRoleResult =
  | { outcome: "deactivated" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "role" };

/**
 * The owner sets deactivatedAt on one other person's role in this business.
 * The row, the account, other roles, and other businesses stay.
 */
export async function deactivateEmployeeRole(input: {
  sessionId: unknown;
  membershipId: unknown;
  roleId: unknown;
  now?: Date;
}): Promise<DeactivateEmployeeRoleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRole);
  if ("error" in opened) {
    return opened;
  }
  const roleId = roleIdentity(input.roleId);
  if (roleId === null) {
    return { error: "role" };
  }
  let blocked: DeactivateEmployeeRoleResult | null = null;
  const deactivated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return false;
    }
    const current = await lockRole(tx, opened.businessId, roleId);
    if (current === null || current.userId === opened.userId || current.deactivatedAt !== null) {
      blocked = { error: "role" };
      return false;
    }
    const marked = await tx.userRole.updateMany({
      where: {
        id: current.id,
        businessId: opened.businessId,
        userId: current.userId,
        deactivatedAt: null,
      },
      data: { deactivatedAt: now },
    });
    if (marked.count !== 1) {
      throw new Error("The role could not be deactivated.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "UserRole",
      entityId: current.id,
      action: "ROLE_DEACTIVATED",
      afterData: { role: current.role, deactivated: true },
    });
    return true;
  });
  if (!deactivated) {
    return blocked ?? { error: "role" };
  }
  return { outcome: "deactivated" };
}

async function lockRole(
  tx: Prisma.TransactionClient,
  businessId: string,
  roleId: string,
): Promise<{ id: string; userId: string; role: string; deactivatedAt: Date | null } | null> {
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "UserRole"
    WHERE id = ${roleId}::uuid AND "businessId" = ${businessId}::uuid
    FOR UPDATE
  `;
  const role = await tx.userRole.findUnique({
    where: { id: roleId },
    select: { id: true, userId: true, businessId: true, role: true, deactivatedAt: true },
  });
  if (role === null || role.businessId !== businessId) {
    return null;
  }
  return role;
}

function roleIdentity(value: unknown): string | null {
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    return null;
  }
  return value;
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
  if (!entitlement.operationalAccess) {
    return "subscription";
  }
  return null;
}
