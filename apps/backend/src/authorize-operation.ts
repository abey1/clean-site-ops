import { getPrismaClient, verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { verifyAccessToken } from "./access-token.js";
import { enforceSubscription } from "./entitlement.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const businessRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type OperationalRole = (typeof businessRoles)[number];

export type OperationalAccess =
  | { error: "session" | "subscription" | "business" }
  | { outcome: "allowed"; businessId: string; role: OperationalRole };

/**
 * Gate for an operational request.
 * Membership is read first. An inactive business is refused before the
 * subscription is read. The business context is set only after that role
 * is still active for the session's user.
 */
export async function authorizeOperationalAccess(input: {
  accessToken: string | null;
  membershipId: string | null;
  signingKey: string;
  now?: Date;
}): Promise<OperationalAccess> {
  const now = input.now ?? new Date();
  if (input.accessToken === null || input.membershipId === null || !uuidPattern.test(input.membershipId)) {
    return { error: "session" };
  }
  const token = verifyAccessToken(input.accessToken, input.signingKey, now);
  if (token === null) {
    return { error: "session" };
  }
  const prisma = getPrismaClient("app_api");
  const session = await prisma.authSession.findUnique({ where: { id: token.sessionId } });
  if (
    session === null ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= now.getTime()
  ) {
    return { error: "session" };
  }
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { accountStatus: true },
  });
  if (user === null || user.accountStatus !== "ACTIVE") {
    return { error: "session" };
  }

  const membership = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.sign_in_user_id', ${session.userId}, true)`;
    const roles = await tx.userRole.findMany({
      where: { userId: session.userId },
      select: { id: true, businessId: true, role: true, deactivatedAt: true },
    });
    if (!roles.some((role) => role.deactivatedAt === null)) {
      return null;
    }
    const presented = roles.find((role) => role.id === input.membershipId);
    if (presented === undefined || presented.deactivatedAt !== null) {
      return null;
    }
    if (!isOperationalRole(presented.role)) {
      return null;
    }
    return { businessId: presented.businessId, role: presented.role };
  });
  if (membership === null) {
    return { error: "session" };
  }

  const business = await withBusinessContext(verifiedBusinessId(membership.businessId), (tx) =>
    tx.business.findUnique({
      where: { id: membership.businessId },
      select: { status: true },
    }),
  );
  if (business === null || business.status !== "ACTIVE") {
    return { error: "business" };
  }

  const entitlement = await enforceSubscription(verifiedBusinessId(membership.businessId));
  if (!entitlement.operationalAccess) {
    return { error: "subscription" };
  }
  return { outcome: "allowed", businessId: membership.businessId, role: membership.role };
}

export function readBearerToken(header: string | undefined): string | null {
  if (header === undefined || !header.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  if (token === "" || token.includes(" ")) {
    return null;
  }
  return token;
}

function isOperationalRole(role: string): role is OperationalRole {
  return (businessRoles as readonly string[]).includes(role);
}
