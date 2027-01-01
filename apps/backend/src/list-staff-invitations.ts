import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const staffInviteRoles = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

export type StaffInvitationStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";

export type StaffInvitation = {
  id: string;
  email: string;
  role: "Cleaner" | "Supervisor";
  status: StaffInvitationStatus;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
};

export type ListedStaffInvitations =
  | { outcome: "listed"; invitations: StaffInvitation[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * Cleaner and supervisor invitations for an owner or receptionist.
 * Receptionist invitations stay owner-only and are not listed here.
 * Tokens and hashes are never returned.
 */
export async function listStaffInvitations(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedStaffInvitations> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, staffInviteRoles);
  if ("error" in opened) return opened;
  let blocked: ListedStaffInvitations | null = null;
  const invitations = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.invitation.findMany({
      where: {
        businessId: opened.businessId,
        invitedRole: { in: ["CLEANER", "SUPERVISOR"] },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        invitedEmail: true,
        invitedRole: true,
        status: true,
        createdAt: true,
        expiresAt: true,
        acceptedAt: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      email: row.invitedEmail,
      role: row.invitedRole === "SUPERVISOR" ? "Supervisor" as const : "Cleaner" as const,
      status: displayStatus(row.status, row.expiresAt, now),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
    }));
  });
  if (invitations === null) return blocked ?? { error: "forbidden" };
  return { outcome: "listed", invitations };
}

export function displayStatus(
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED",
  expiresAt: Date,
  now: Date,
): StaffInvitationStatus {
  if (status === "ACCEPTED" || status === "REVOKED" || status === "EXPIRED") return status;
  return expiresAt.getTime() <= now.getTime() ? "EXPIRED" : "PENDING";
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
