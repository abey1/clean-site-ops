import { getPrismaClient } from "@cleaning-platform/database";
import { verifyPassword } from "./password.js";

export const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ROLE_LABELS = {
  BUSINESS_OWNER: "Owner",
  SUPERVISOR: "Supervisor",
  RECEPTIONIST: "Receptionist",
  CLEANER: "Cleaner",
} as const;

export type RoleLabel = (typeof ROLE_LABELS)[keyof typeof ROLE_LABELS];

export type MembershipChoice = {
  id: string;
  businessName: string;
  role: RoleLabel;
  selectable: boolean;
  notice: "subscription-inactive" | "owner-limited" | "business-inactive" | null;
};

export type SignedInMembership = {
  outcome: "signed-in";
  sessionId: string;
  membershipId: string;
  businessName: string;
  role: RoleLabel;
  access: "operations" | "owner-limited";
  businessInactive: boolean;
};

export type SignInResult =
  | { error: "credentials" | "account" | "selection" }
  | { outcome: "no-membership" }
  | { outcome: "choose"; memberships: MembershipChoice[] }
  | SignedInMembership;

type LoadedMembership = MembershipChoice & {
  access: SignedInMembership["access"];
  businessInactive: boolean;
};

/**
 * Check the password, then the account status, then each active membership.
 * User and AuthSession are read with no business context. Membership rows are
 * read only after the transaction sets app.sign_in_user_id to the verified user.
 */
export async function signIn(input: {
  email: string;
  password: string;
  membershipId?: string;
}): Promise<SignInResult> {
  const email = input.email.trim().toLowerCase();
  if (email === "" || email.length > 254 || input.password === "") {
    return { error: "credentials" };
  }
  if (input.membershipId !== undefined && !uuidPattern.test(input.membershipId)) {
    return { error: "selection" };
  }

  const prisma = getPrismaClient("app_api");
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, passwordHash: true, accountStatus: true },
  });
  const passwordMatches = verifyPassword(input.password, user?.passwordHash ?? null);
  if (user === null || !passwordMatches) {
    return { error: "credentials" };
  }
  if (user.accountStatus !== "ACTIVE") {
    return { error: "account" };
  }

  const memberships = await loadMemberships(user.id);
  if (memberships.length === 0) {
    return { outcome: "no-membership" };
  }

  const selectable = memberships.filter((membership) => membership.selectable);
  const requested =
    input.membershipId === undefined
      ? selectable.length === 1 && memberships.length === 1
        ? selectable[0]
        : undefined
      : memberships.find(
          (membership) => membership.id === input.membershipId && membership.selectable,
        );
  if (input.membershipId !== undefined && requested === undefined) {
    return { error: "selection" };
  }
  if (requested === undefined) {
    return {
      outcome: "choose",
      memberships: memberships.map(toChoice),
    };
  }

  const sessionId = await openSession(user.id);
  return {
    outcome: "signed-in",
    sessionId,
    membershipId: requested.id,
    businessName: requested.businessName,
    role: requested.role,
    access: requested.access,
    businessInactive: requested.businessInactive,
  };
}

async function loadMemberships(userId: string): Promise<LoadedMembership[]> {
  const prisma = getPrismaClient("app_api");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.sign_in_user_id', ${userId}, true)`;
    const roles = await tx.userRole.findMany({
      where: { userId, deactivatedAt: null },
      select: { id: true, businessId: true, role: true },
      orderBy: { createdAt: "asc" },
    });
    const memberships: LoadedMembership[] = [];
    for (const role of roles) {
      await tx.$executeRaw`SELECT set_config('app.business_id', ${role.businessId}, true)`;
      const business = await tx.business.findUnique({
        where: { id: role.businessId },
        select: { legalName: true, tradingName: true, status: true },
      });
      const subscription = await tx.subscription.findUnique({
        where: { businessId: role.businessId },
        select: { status: true },
      });
      if (business === null) {
        continue;
      }
      memberships.push(describeMembership(role, business, subscription?.status ?? null));
    }
    return memberships;
  });
}

function describeMembership(
  role: { id: string; role: keyof typeof ROLE_LABELS },
  business: { legalName: string; tradingName: string | null; status: string },
  subscriptionStatus: string | null,
): LoadedMembership {
  const businessName = business.tradingName?.trim() || business.legalName;
  const label = ROLE_LABELS[role.role];
  const businessActive = business.status === "ACTIVE";
  const businessInactive = !businessActive;
  const subscriptionActive = subscriptionStatus === "active";
  if (role.role === "BUSINESS_OWNER") {
    if (businessActive && subscriptionActive) {
      return {
        id: role.id,
        businessName,
        role: label,
        selectable: true,
        notice: null,
        access: "operations",
        businessInactive,
      };
    }
    return {
      id: role.id,
      businessName,
      role: label,
      selectable: true,
      notice: "owner-limited",
      access: "owner-limited",
      businessInactive,
    };
  }
  if (businessActive && subscriptionActive) {
    return {
      id: role.id,
      businessName,
      role: label,
      selectable: true,
      notice: null,
      access: "operations",
      businessInactive,
    };
  }
  return {
    id: role.id,
    businessName,
    role: label,
    selectable: false,
    notice: businessActive ? "subscription-inactive" : "business-inactive",
    access: "operations",
    businessInactive,
  };
}

function toChoice(membership: LoadedMembership): MembershipChoice {
  return {
    id: membership.id,
    businessName: membership.businessName,
    role: membership.role,
    selectable: membership.selectable,
    notice: membership.notice,
  };
}

async function openSession(userId: string): Promise<string> {
  const prisma = getPrismaClient("app_api");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
    `;
    const existing = await tx.authSession.findUnique({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { lastLoginAt: now } });
    if (
      existing !== null &&
      existing.revokedAt === null &&
      existing.expiresAt.getTime() > now.getTime()
    ) {
      await tx.authSession.update({
        where: { userId },
        data: { lastUsedAt: now, expiresAt },
      });
      return existing.id;
    }
    if (existing !== null) {
      await tx.authSession.delete({ where: { userId } });
    }
    const created = await tx.authSession.create({
      data: { userId, expiresAt, lastUsedAt: now },
    });
    return created.id;
  });
}

/**
 * The same session lists the user's active memberships.
 * A deactivated role is omitted. Business and subscription eligibility are rechecked.
 */
export async function listSessionMemberships(input: {
  sessionId: unknown;
  now?: Date;
}): Promise<{ outcome: "listed"; memberships: MembershipChoice[] } | { error: "session" }> {
  const now = input.now ?? new Date();
  const opened = await openPresentedSession(input.sessionId, now);
  if ("error" in opened) {
    return opened;
  }
  const memberships = await loadMemberships(opened.userId);
  return { outcome: "listed", memberships: memberships.map(toChoice) };
}

/**
 * Move the signed-in session to another active membership.
 * The session row stays. The selected business and role are rechecked.
 */
export async function switchMembership(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<SignedInMembership | { error: "session" | "selection" }> {
  const now = input.now ?? new Date();
  const opened = await openPresentedSession(input.sessionId, now);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.membershipId !== "string" || !uuidPattern.test(input.membershipId)) {
    return { error: "selection" };
  }
  const memberships = await loadMemberships(opened.userId);
  const requested = memberships.find(
    (membership) => membership.id === input.membershipId && membership.selectable,
  );
  if (requested === undefined) {
    return { error: "selection" };
  }
  const prisma = getPrismaClient("app_api");
  const marked = await prisma.authSession.updateMany({
    where: { id: opened.sessionId, userId: opened.userId, revokedAt: null },
    data: { lastUsedAt: now },
  });
  if (marked.count !== 1) {
    return { error: "session" };
  }
  return {
    outcome: "signed-in",
    sessionId: opened.sessionId,
    membershipId: requested.id,
    businessName: requested.businessName,
    role: requested.role,
    access: requested.access,
    businessInactive: requested.businessInactive,
  };
}

async function openPresentedSession(
  sessionId: unknown,
  now: Date,
): Promise<{ sessionId: string; userId: string } | { error: "session" }> {
  if (typeof sessionId !== "string" || !uuidPattern.test(sessionId)) {
    return { error: "session" };
  }
  const prisma = getPrismaClient("app_api");
  return prisma.$transaction(async (tx) => {
    const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (presented === null || presented.revokedAt !== null || presented.expiresAt.getTime() <= now.getTime()) {
      return { error: "session" as const };
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${presented.userId}::uuid FOR UPDATE
    `;
    const current = await tx.authSession.findUnique({ where: { userId: presented.userId } });
    if (
      current === null ||
      current.id !== sessionId ||
      current.revokedAt !== null ||
      current.expiresAt.getTime() <= now.getTime()
    ) {
      return { error: "session" as const };
    }
    const user = await tx.user.findUnique({
      where: { id: presented.userId },
      select: { accountStatus: true },
    });
    if (user === null || user.accountStatus !== "ACTIVE") {
      return { error: "session" as const };
    }
    return { sessionId: current.id, userId: presented.userId };
  });
}
