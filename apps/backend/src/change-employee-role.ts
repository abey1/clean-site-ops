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

export type ChangeEmployeeRoleResult =
  | { outcome: "invited" }
  | { outcome: "invited"; mail: "unsent" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "role" | "invitation" };

/**
 * The owner invites a role this person has never held.
 * The current role row stays. The owner may deactivate it in the same step, or leave it active.
 * Restoring a role the person already holds is a separate invitation.
 */
export async function changeEmployeeRole(input: {
  sessionId: unknown;
  membershipId: unknown;
  roleId: unknown;
  invitedRole: unknown;
  deactivateCurrent: unknown;
  now?: Date;
}): Promise<ChangeEmployeeRoleResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRole);
  if ("error" in opened) {
    return opened;
  }
  const roleId = roleIdentity(input.roleId);
  const invitedRole = invitationRole(input.invitedRole);
  if (roleId === null || invitedRole === null || typeof input.deactivateCurrent !== "boolean") {
    return { error: "role" };
  }
  const deactivateCurrent = input.deactivateCurrent;
  const lifetimeSeconds = readWholeNumber(
    process.env["INVITATION_LIFETIME_SECONDS"],
    "INVITATION_LIFETIME_SECONDS",
  );
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1000);
  let blocked: ChangeEmployeeRoleResult | null = null;
  let invitedEmail: string | null = null;
  const invitationId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const currentRows = await tx.$queryRaw<
      Array<{ id: string; userId: string; role: string; deactivatedAt: Date | null }>
    >`
      SELECT id, "userId", role::text AS role, "deactivatedAt"
      FROM "UserRole"
      WHERE id = ${roleId}::uuid AND "businessId" = ${opened.businessId}::uuid
      FOR UPDATE
    `;
    const current = currentRows[0];
    if (
      current === undefined ||
      current.userId === opened.userId ||
      current.role === "BUSINESS_OWNER" ||
      current.deactivatedAt !== null ||
      current.role === invitedRole
    ) {
      blocked = { error: "role" };
      return null;
    }
    const held = await tx.userRole.findFirst({
      where: { businessId: opened.businessId, userId: current.userId, role: invitedRole },
      select: { id: true },
    });
    if (held !== null) {
      blocked = { error: "role" };
      return null;
    }
    const person = await tx.user.findUnique({
      where: { id: current.userId },
      select: { email: true },
    });
    const email = person === null ? null : person.email.trim().toLowerCase();
    if (email === null || email === "") {
      blocked = { error: "role" };
      return null;
    }
    const pending = await tx.invitation.findFirst({
      where: {
        businessId: opened.businessId,
        invitedEmail: email,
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
    if (deactivateCurrent) {
      const marked = await tx.userRole.updateMany({
        where: { id: current.id, businessId: opened.businessId, deactivatedAt: null },
        data: { deactivatedAt: now },
      });
      if (marked.count !== 1) {
        throw new Error("The current role could not be deactivated.");
      }
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "UserRole",
        entityId: current.id,
        action: "ROLE_DEACTIVATED",
        afterData: { role: current.role, deactivated: true },
      });
    }
    const created = await tx.invitation.create({
      data: {
        businessId: opened.businessId,
        invitedEmail: email,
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
      action: "ROLE_CHANGE_INVITED",
      afterData: {
        invitedEmail: email,
        invitedRole,
        currentRole: current.role,
        deactivateCurrent,
        status: "PENDING",
        expiresAt: expiresAt.toISOString(),
      },
    });
    invitedEmail = email;
    return created.id;
  });
  if (invitationId === null || invitedEmail === null) {
    return blocked ?? { error: "role" };
  }
  try {
    await deliverInvitationMail({
      to: invitedEmail,
      link: invitationLink(invitationPublicOrigin(), token),
    });
  } catch {
    return { outcome: "invited", mail: "unsent" };
  }
  try {
    const marked = await withBusinessContext(verifiedBusinessId(opened.businessId), (tx) =>
      tx.invitation.updateMany({
        where: { id: invitationId, businessId: opened.businessId, emailSentAt: null },
        data: { emailSentAt: new Date() },
      }),
    );
    if (marked.count !== 1) {
      return { outcome: "invited", mail: "unsent" };
    }
  } catch {
    return { outcome: "invited", mail: "unsent" };
  }
  return { outcome: "invited" };
}

function roleIdentity(value: unknown): string | null {
  if (typeof value !== "string" || !uuidPattern.test(value)) return null;
  return value;
}

function invitationRole(value: unknown): InvitationRole | null {
  if (value === "CLEANER" || value === "SUPERVISOR" || value === "RECEPTIONIST") return value;
  return null;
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
  if (!entitlement.operationalAccess) return "subscription";
  return null;
}
