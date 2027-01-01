import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { createAccountToken, hashAccountToken } from "./account-token.js";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import {
  deliverInvitationMail,
  invitationLink,
  invitationPublicOrigin,
} from "./invitation-mail.js";
import { openInviteMembership } from "./open-invite-membership.js";
import { readWholeNumber } from "./settings.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ownerRole = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

const invitationRoles = ["CLEANER", "SUPERVISOR", "RECEPTIONIST"] as const;

type InvitationRole = (typeof invitationRoles)[number];

export type RestoreEmployeeRoleResult =
  | { outcome: "invited" }
  | { outcome: "invited"; mail: "unsent" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "role" | "invitation" };

/**
 * Send a new invitation for a role this person already holds and that is deactivated.
 * deactivatedAt stays set until the person accepts that invitation.
 */
export async function restoreEmployeeRole(input: {
  sessionId: unknown;
  membershipId: unknown;
  roleId: unknown;
  now?: Date;
}): Promise<RestoreEmployeeRoleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRole);
  if ("error" in opened) {
    return opened;
  }
  const roleId = roleIdentity(input.roleId);
  if (roleId === null) {
    return { error: "role" };
  }
  const lifetimeSeconds = readWholeNumber(
    process.env["INVITATION_LIFETIME_SECONDS"],
    "INVITATION_LIFETIME_SECONDS",
  );
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1000);
  let blocked: RestoreEmployeeRoleResult | null = null;
  const email = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await lockRole(tx, opened.businessId, roleId);
    const invitedRole = current === null ? null : invitationRole(current.role);
    if (
      current === null ||
      invitedRole === null ||
      current.userId === opened.userId ||
      current.deactivatedAt === null
    ) {
      blocked = { error: "role" };
      return null;
    }
    const person = await tx.user.findUnique({
      where: { id: current.userId },
      select: { email: true },
    });
    if (person === null) {
      blocked = { error: "role" };
      return null;
    }
    const invitedEmail = person.email.trim().toLowerCase();
    const pending = await tx.invitation.findFirst({
      where: {
        businessId: opened.businessId,
        invitedEmail,
        invitedRole,
        status: "PENDING",
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (pending !== null) {
      blocked = { error: "invitation" };
      return null;
    }
    const created = await tx.invitation.create({
      data: {
        businessId: opened.businessId,
        invitedEmail,
        invitedRole,
        invitedByUserId: opened.userId,
        tokenHash,
        status: "PENDING",
        expiresAt,
      },
      select: { id: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Invitation",
      entityId: created.id,
      action: "ROLE_RESTORATION_INVITED",
      afterData: {
        invitedEmail,
        invitedRole,
        status: "PENDING",
        expiresAt: expiresAt.toISOString(),
      },
    });
    return invitedEmail;
  });
  if (email === null) {
    return blocked ?? { error: "role" };
  }
  try {
    await deliverInvitationMail({
      to: email,
      link: invitationLink(invitationPublicOrigin(), token),
    });
  } catch {
    return { outcome: "invited", mail: "unsent" };
  }
  try {
    const marked = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      return tx.invitation.updateMany({
        where: { businessId: opened.businessId, tokenHash, emailSentAt: null },
        data: { emailSentAt: new Date() },
      });
    });
    if (marked.count !== 1) {
      return { outcome: "invited", mail: "unsent" };
    }
  } catch {
    return { outcome: "invited", mail: "unsent" };
  }
  return { outcome: "invited" };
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

function invitationRole(role: string): InvitationRole | null {
  if ((invitationRoles as readonly string[]).includes(role)) {
    return role as InvitationRole;
  }
  return null;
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
