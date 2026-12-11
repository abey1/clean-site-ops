import { getPrismaClient, verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { verifyAccessToken } from "./access-token.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

export type StaffRole = (typeof staffRoles)[number];

/** Actions a protected request may ask to perform. Plan features use the entitlement service. */
export const STAFF_ACTIONS = {
  "invite-owner": { roles: ["BUSINESS_OWNER"], feature: null },
  "notification-centre": {
    roles: staffRoles,
    feature: "notificationCentre",
  },
  push: { roles: staffRoles, feature: "push" },
} as const;

export type StaffAction = keyof typeof STAFF_ACTIONS;

export type StaffAuthorization =
  | { error: "session" | "business" | "subscription" | "forbidden" | "entitlement" }
  | { outcome: "allowed"; businessId: string; role: StaffRole; action: StaffAction };

/**
 * Decide one protected action from the server session.
 * The caller names a membership. The business and role come from that row,
 * not from a business id or role name in the request.
 */
export async function authorizeStaffAction(input: {
  accessToken: string | null;
  membershipId: string | null;
  action: string | null;
  signingKey: string;
  now?: Date;
}): Promise<StaffAuthorization> {
  const action = parseAction(input.action);
  if (action === null || input.accessToken === null || input.membershipId === null) {
    return { error: "session" };
  }
  if (!uuidPattern.test(input.membershipId)) {
    return { error: "session" };
  }
  const now = input.now ?? new Date();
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
    const presented = roles.find((role) => role.id === input.membershipId);
    if (presented === undefined || presented.deactivatedAt !== null || !isStaffRole(presented.role)) {
      return null;
    }
    return { businessId: presented.businessId, role: presented.role };
  });
  if (membership === null) {
    return { error: "session" };
  }

  const business = await withBusinessContext(verifiedBusinessId(membership.businessId), async (tx) => {
    return tx.business.findUnique({
      where: { id: membership.businessId },
      select: {
        status: true,
        subscription: { select: { status: true, plan: true } },
      },
    });
  });
  if (business === null || business.status !== "ACTIVE") {
    return { error: "business" };
  }
  const entitlement = business.subscription === null
    ? { operationalAccess: false, notificationCentre: false, push: false }
    : evaluateSubscriptionEntitlement(business.subscription);
  if (!entitlement.operationalAccess) {
    return { error: "subscription" };
  }
  const rule = STAFF_ACTIONS[action];
  if (!(rule.roles as readonly StaffRole[]).includes(membership.role)) {
    return { error: "forbidden" };
  }
  if (rule.feature !== null && !entitlement[rule.feature]) {
    return { error: "entitlement" };
  }
  return {
    outcome: "allowed",
    businessId: membership.businessId,
    role: membership.role,
    action,
  };
}

export function parseAction(action: string | null): StaffAction | null {
  if (action === null) {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(STAFF_ACTIONS, action)) {
    return action as StaffAction;
  }
  return null;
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

function isStaffRole(role: string): role is StaffRole {
  return (staffRoles as readonly string[]).includes(role);
}
