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
const supervisorManageRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

export type PendingCleanerInvitation = {
  id: string;
  email: string;
  expiresAt: string;
};

export type ListCleanerInvitationsResult =
  | { outcome: "listed"; invitations: PendingCleanerInvitation[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

export type ResendCleanerInvitationResult =
  | { outcome: "resent" }
  | { outcome: "resent"; mail: "unsent" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "invitation" };

export type RevokeCleanerInvitationResult =
  | { outcome: "revoked" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "invitation" };

/**
 * Waiting cleaner invitations for the signed-in membership's business.
 * The list has no token and no hash.
 */
export async function listPendingCleanerInvitations(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListCleanerInvitationsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListCleanerInvitationsResult | null = null;
  const invitations = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.invitation.findMany({
      where: {
        businessId: opened.businessId,
        invitedRole: "CLEANER",
        status: "PENDING",
        expiresAt: { gt: now },
      },
      select: { id: true, invitedEmail: true, expiresAt: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      email: row.invitedEmail,
      expiresAt: row.expiresAt.toISOString(),
    }));
  });
  if (invitations === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", invitations };
}

/**
 * Replace the hash on one waiting cleaner invitation and send the new link.
 * The previous link stops matching. The row stays pending.
 */
export async function resendCleanerInvitation(input: {
  sessionId: unknown;
  membershipId: unknown;
  invitationId: unknown;
  now?: Date;
}): Promise<ResendCleanerInvitationResult> {
  return resendInvitation(input, "CLEANER");
}

/** Owner or receptionist can resend a waiting supervisor invitation. */
export async function resendSupervisorInvitation(input: {
  sessionId: unknown;
  membershipId: unknown;
  invitationId: unknown;
  now?: Date;
}): Promise<ResendCleanerInvitationResult> {
  return resendInvitation(input, "SUPERVISOR", supervisorManageRoles);
}

async function resendInvitation(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    invitationId: unknown;
    now?: Date;
  },
  invitedRole: "CLEANER" | "SUPERVISOR",
  allowedRoles?: readonly string[],
): Promise<ResendCleanerInvitationResult> {
  const now = input.now ?? new Date();
  const opened = allowedRoles === undefined
    ? await openInviteMembership(input.sessionId, input.membershipId, now)
    : await openInviteMembership(input.sessionId, input.membershipId, now, allowedRoles);
  if ("error" in opened) {
    return opened;
  }
  const invitationId = invitationIdentity(input.invitationId);
  if (invitationId === null) {
    return { error: "invitation" };
  }
  const lifetimeSeconds = readWholeNumber(
    process.env["INVITATION_LIFETIME_SECONDS"],
    "INVITATION_LIFETIME_SECONDS",
  );
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1000);
  let blocked: ResendCleanerInvitationResult | null = null;
  const email = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await lockInvitation(tx, opened.businessId, invitationId, now, invitedRole);
    if (current === null) {
      blocked = { error: "invitation" };
      return null;
    }
    const replaced = await tx.invitation.updateMany({
      where: {
        id: current.id,
        businessId: opened.businessId,
        status: "PENDING",
        invitedRole,
        tokenHash: current.tokenHash,
      },
      data: { tokenHash, expiresAt, emailSentAt: null },
    });
    if (replaced.count !== 1) {
      throw new Error("The invitation could not be resent.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Invitation",
      entityId: current.id,
      action: "INVITATION_RESENT",
      afterData: {
        invitedEmail: current.invitedEmail,
        invitedRole,
        status: "PENDING",
        expiresAt: expiresAt.toISOString(),
      },
    });
    return current.invitedEmail;
  });
  if (email === null) {
    return blocked ?? { error: "invitation" };
  }
  try {
    await deliverInvitationMail({
      to: email,
      link: invitationLink(invitationPublicOrigin(), token),
    });
  } catch {
    return { outcome: "resent", mail: "unsent" };
  }
  try {
    const marked = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      return tx.invitation.updateMany({
        where: {
          id: invitationId,
          businessId: opened.businessId,
          tokenHash,
          emailSentAt: null,
        },
        data: { emailSentAt: new Date() },
      });
    });
    if (marked.count !== 1) {
      return { outcome: "resent", mail: "unsent" };
    }
  } catch {
    return { outcome: "resent", mail: "unsent" };
  }
  return { outcome: "resent" };
}

/**
 * Mark one waiting cleaner invitation revoked.
 * An accepted, expired, or already revoked row stays as it is.
 */
export async function revokeCleanerInvitation(input: {
  sessionId: unknown;
  membershipId: unknown;
  invitationId: unknown;
  now?: Date;
}): Promise<RevokeCleanerInvitationResult> {
  return revokeInvitation(input, "CLEANER");
}

/** Owner or receptionist can revoke a waiting supervisor invitation. */
export async function revokeSupervisorInvitation(input: {
  sessionId: unknown;
  membershipId: unknown;
  invitationId: unknown;
  now?: Date;
}): Promise<RevokeCleanerInvitationResult> {
  return revokeInvitation(input, "SUPERVISOR", supervisorManageRoles);
}

async function revokeInvitation(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    invitationId: unknown;
    now?: Date;
  },
  invitedRole: "CLEANER" | "SUPERVISOR",
  allowedRoles?: readonly string[],
): Promise<RevokeCleanerInvitationResult> {
  const now = input.now ?? new Date();
  const opened = allowedRoles === undefined
    ? await openInviteMembership(input.sessionId, input.membershipId, now)
    : await openInviteMembership(input.sessionId, input.membershipId, now, allowedRoles);
  if ("error" in opened) {
    return opened;
  }
  const invitationId = invitationIdentity(input.invitationId);
  if (invitationId === null) {
    return { error: "invitation" };
  }
  let blocked: RevokeCleanerInvitationResult | null = null;
  const revoked = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return false;
    }
    const current = await lockInvitation(tx, opened.businessId, invitationId, now, invitedRole);
    if (current === null) {
      blocked = { error: "invitation" };
      return false;
    }
    const marked = await tx.invitation.updateMany({
      where: {
        id: current.id,
        businessId: opened.businessId,
        status: "PENDING",
        invitedRole,
        tokenHash: current.tokenHash,
      },
      data: { status: "REVOKED", revokedAt: now },
    });
    if (marked.count !== 1) {
      throw new Error("The invitation could not be revoked.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Invitation",
      entityId: current.id,
      action: "INVITATION_REVOKED",
      afterData: {
        invitedEmail: current.invitedEmail,
        invitedRole,
        status: "REVOKED",
      },
    });
    return true;
  });
  if (!revoked) {
    return blocked ?? { error: "invitation" };
  }
  return { outcome: "revoked" };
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

async function lockInvitation(
  tx: Prisma.TransactionClient,
  businessId: string,
  invitationId: string,
  now: Date,
  invitedRole: "CLEANER" | "SUPERVISOR",
): Promise<{ id: string; invitedEmail: string; tokenHash: string } | null> {
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Invitation"
    WHERE id = ${invitationId}::uuid AND "businessId" = ${businessId}::uuid
    FOR UPDATE
  `;
  const current = await tx.invitation.findUnique({
    where: { id: invitationId },
    select: {
      id: true,
      businessId: true,
      invitedEmail: true,
      invitedRole: true,
      status: true,
      tokenHash: true,
      expiresAt: true,
    },
  });
  if (
    current === null ||
    current.businessId !== businessId ||
    current.invitedRole !== invitedRole ||
    current.status !== "PENDING" ||
    current.expiresAt.getTime() <= now.getTime()
  ) {
    return null;
  }
  return current;
}

function invitationIdentity(value: unknown): string | null {
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    return null;
  }
  return value;
}
