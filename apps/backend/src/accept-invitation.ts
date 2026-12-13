import {
  getPrismaClient,
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { hashAccountToken } from "./account-token.js";
import { createDefaultNotificationPreferences } from "./notification-catalogue.js";
import { appendAuditEvent } from "./audit-event.js";
import { hashPassword, verifyPassword } from "./password.js";

const PASSWORD_HASH_LIMIT = 255;

const roleLabels = {
  CLEANER: "Cleaner",
  SUPERVISOR: "Supervisor",
  RECEPTIONIST: "Receptionist",
} as const;

type InvitationRole = keyof typeof roleLabels;

export type InvitationPreview =
  | {
      outcome: "ready";
      businessName: string;
      role: (typeof roleLabels)[InvitationRole];
      email: string;
      account: "new" | "existing" | "unverified";
    }
  | { error: "invitation" };

export type InvitationAcceptance =
  | { outcome: "accepted" }
  | { error: "invitation" | "name" | "password" | "unverified" | "role" | "account" };

type OpenInvitation = {
  id: string;
  businessId: string;
  invitedEmail: string;
  invitedRole: InvitationRole;
  invitedByUserId: string;
};

let failAcceptance: () => void = () => {};

/** Tests force the acceptance transaction to roll back after the writes. */
export function setAcceptanceFailure(next: () => void): void {
  failAcceptance = next;
}

export function resetAcceptanceFailure(): void {
  failAcceptance = () => {};
}

/**
 * Describe one invitation from its token.
 * The business id comes from that row. The browser does not choose it.
 */
export async function readInvitation(input: {
  token: unknown;
  now?: Date;
}): Promise<InvitationPreview> {
  const now = input.now ?? new Date();
  const opened = await openInvitation(input.token, now);
  if ("error" in opened) {
    return opened;
  }
  const businessName = await businessLabel(opened.businessId);
  if (businessName === null) {
    return { error: "invitation" };
  }
  const account = await accountKind(opened.invitedEmail);
  return {
    outcome: "ready",
    businessName,
    role: roleLabels[opened.invitedRole],
    email: opened.invitedEmail,
    account,
  };
}

/**
 * Accept one invitation.
 * A new person, the role, and the profile commit together.
 * An existing person reuses that User. A rolled-back attempt leaves no new User.
 */
export async function acceptInvitation(input: {
  token: unknown;
  name: unknown;
  password: unknown;
  now?: Date;
}): Promise<InvitationAcceptance> {
  const now = input.now ?? new Date();
  const opened = await openInvitation(input.token, now);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.password !== "string" || input.password === "") {
    return { error: "password" };
  }
  const password = input.password;
  const name = personName(input.name);
  const passwordHash = hashPassword(password);
  if (passwordHash.length > PASSWORD_HASH_LIMIT) {
    return { error: "password" };
  }
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        tokenHash: string;
        expiresAt: Date;
        invitedEmail: string;
        invitedRole: string;
        invitedByUserId: string;
      }>
    >`
      SELECT id::text, status::text, "tokenHash", "expiresAt", "invitedEmail",
             "invitedRole"::text, "invitedByUserId"::text
      FROM "Invitation"
      WHERE id = ${opened.id}::uuid
        AND "businessId" = ${opened.businessId}::uuid
        AND "tokenHash" = ${hashAccountToken(tokenText(input.token) ?? "")}
      FOR UPDATE
    `;
    const invitation = locked[0];
    const expiresAt = invitation === undefined ? null : new Date(invitation.expiresAt);
    if (
      invitation === undefined ||
      expiresAt === null ||
      Number.isNaN(expiresAt.getTime()) ||
      invitation.status !== "PENDING" ||
      expiresAt.getTime() <= now.getTime() ||
      !isInvitationRole(invitation.invitedRole)
    ) {
      return { error: "invitation" as const };
    }
    const holders = await tx.$queryRaw<
      Array<{ id: string; accountStatus: string; emailVerifiedAt: Date | null; passwordHash: string | null }>
    >`
      SELECT id::text, "accountStatus"::text, "emailVerifiedAt", "passwordHash"
      FROM "User"
      WHERE lower(email) = lower(${invitation.invitedEmail})
      FOR UPDATE
    `;
    const holder = holders[0];
    let userId: string;
    if (holder === undefined) {
      if (name === null) {
        return { error: "name" as const };
      }
      const created = await tx.user.create({
        data: {
          name,
          email: invitation.invitedEmail,
          passwordHash,
          accountStatus: "ACTIVE",
          emailVerifiedAt: now,
          createdByUserId: invitation.invitedByUserId,
        },
        select: { id: true },
      });
      userId = created.id;
      await insertMembership(tx, userId, opened.businessId, invitation.invitedRole);
    } else {
      if (holder.emailVerifiedAt === null) {
        return { error: "unverified" as const };
      }
      if (holder.accountStatus !== "ACTIVE") {
        return { error: "account" as const };
      }
      if (!verifyPassword(password, holder.passwordHash)) {
        return { error: "password" as const };
      }
      userId = holder.id;
      const membership = await tx.userRole.findUnique({
        where: {
          userId_businessId_role: {
            userId,
            businessId: opened.businessId,
            role: invitation.invitedRole,
          },
        },
        select: { id: true, deactivatedAt: true },
      });
      if (membership !== null && membership.deactivatedAt === null) {
        return { error: "role" as const };
      }
      if (membership === null) {
        await insertMembership(tx, userId, opened.businessId, invitation.invitedRole);
      } else {
        await tx.userRole.update({
          where: { id: membership.id },
          data: { deactivatedAt: null },
        });
        await ensureProfile(tx, userId, opened.businessId, invitation.invitedRole);
      }
    }
    const saved = await tx.invitation.updateMany({
      where: {
        id: invitation.id,
        businessId: opened.businessId,
        status: "PENDING",
        tokenHash: invitation.tokenHash,
      },
      data: { status: "ACCEPTED", acceptedAt: now },
    });
    if (saved.count !== 1) {
      throw new Error("The invitation could not be accepted.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: userId,
      entityType: "Invitation",
      entityId: invitation.id,
      action: "INVITATION_ACCEPTED",
      afterData: { invitedRole: invitation.invitedRole, status: "ACCEPTED" },
    });
    failAcceptance();
    return { outcome: "accepted" as const };
  });
}

async function openInvitation(token: unknown, now: Date): Promise<OpenInvitation | { error: "invitation" }> {
  const raw = tokenText(token);
  if (raw === null) {
    return { error: "invitation" };
  }
  const tokenHash = hashAccountToken(raw);
  const row = await getPrismaClient("app_api").$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.invitation_token_hash', ${tokenHash}, true)`;
    return tx.invitation.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        businessId: true,
        invitedEmail: true,
        invitedRole: true,
        status: true,
        expiresAt: true,
        invitedByUserId: true,
      },
    });
  });
  if (
    row === null ||
    row.status !== "PENDING" ||
    row.expiresAt.getTime() <= now.getTime() ||
    !isInvitationRole(row.invitedRole)
  ) {
    return { error: "invitation" };
  }
  return {
    id: row.id,
    businessId: row.businessId,
    invitedEmail: row.invitedEmail,
    invitedRole: row.invitedRole,
    invitedByUserId: row.invitedByUserId,
  };
}

async function businessLabel(businessId: string): Promise<string | null> {
  const business = await withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.business.findUnique({
      where: { id: businessId },
      select: { legalName: true, tradingName: true },
    }),
  );
  if (business === null) {
    return null;
  }
  const trading = business.tradingName?.trim() ?? "";
  return trading === "" ? business.legalName : trading;
}

async function accountKind(email: string): Promise<"new" | "existing" | "unverified"> {
  const user = await getPrismaClient("app_api").user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { emailVerifiedAt: true },
  });
  if (user === null) {
    return "new";
  }
  return user.emailVerifiedAt === null ? "unverified" : "existing";
}

async function insertMembership(
  tx: Prisma.TransactionClient,
  userId: string,
  businessId: string,
  role: InvitationRole,
): Promise<void> {
  await tx.userRole.create({
    data: { userId, businessId, role },
  });
  await createDefaultNotificationPreferences(tx, userId, businessId);
  await ensureProfile(tx, userId, businessId, role);
}

async function ensureProfile(
  tx: Prisma.TransactionClient,
  userId: string,
  businessId: string,
  role: InvitationRole,
): Promise<void> {
  if (role === "CLEANER") {
    const existing = await tx.cleanerProfile.findUnique({
      where: { businessId_userId: { businessId, userId } },
      select: { userId: true },
    });
    if (existing === null) {
      await tx.cleanerProfile.create({
        data: { businessId, userId, employmentStatus: "ACTIVE" },
      });
    }
    return;
  }
  if (role === "SUPERVISOR") {
    const existing = await tx.supervisorProfile.findUnique({
      where: { businessId_userId: { businessId, userId } },
      select: { userId: true },
    });
    if (existing === null) {
      await tx.supervisorProfile.create({
        data: { businessId, userId, supervisorStatus: "ACTIVE" },
      });
    }
    return;
  }
  const existing = await tx.receptionistProfile.findUnique({
    where: { businessId_userId: { businessId, userId } },
    select: { userId: true },
  });
  if (existing === null) {
    await tx.receptionistProfile.create({
      data: { businessId, userId },
    });
  }
}

function tokenText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const token = value.trim();
  return token === "" ? null : token;
}

function personName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const name = value.trim();
  if (name === "" || name.length > 160) {
    return null;
  }
  return name;
}

function isInvitationRole(value: string): value is InvitationRole {
  return value === "CLEANER" || value === "SUPERVISOR" || value === "RECEPTIONIST";
}
