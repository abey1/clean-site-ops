import { isPlanCode, type PlanCode } from "@cleaning-platform/billing";
import { getPrismaClient, verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SubscriptionView =
  | { plan: PlanCode; status: string; currentPeriodEnd: string | null }
  | { error: "session" | "forbidden" | "subscription" };

export type ConfirmPlanResult =
  | { outcome: "confirmed"; plan: PlanCode }
  | { error: "session" | "forbidden" | "plan" | "subscription" };

/**
 * Read the subscription for the signed-in owner's selected business.
 * An employee is refused. The business context is set only after that check.
 */
export async function readOwnerSubscription(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<SubscriptionView> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  const subscription = await withBusinessContext(verifiedBusinessId(opened.businessId), (tx) =>
    tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { plan: true, status: true, currentPeriodEnd: true },
    }),
  );
  if (subscription === null || !isPlanCode(subscription.plan)) {
    return { error: "subscription" };
  }
  return {
    plan: subscription.plan,
    status: subscription.status,
    currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
  };
}

/**
 * Store the confirmed plan on the existing incomplete subscription.
 * A retry updates that same row. Status and Stripe ids stay as they are.
 */
export async function confirmSubscriptionPlan(input: {
  sessionId: unknown;
  membershipId: unknown;
  plan: unknown;
  now?: Date;
}): Promise<ConfirmPlanResult> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.plan !== "string" || !isPlanCode(input.plan)) {
    return { error: "plan" };
  }
  const plan: PlanCode = input.plan;
  const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const current = await tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { id: true, status: true },
    });
    if (current === null || current.status !== "incomplete") {
      return null;
    }
    const saved = await tx.subscription.updateMany({
      where: { id: current.id, status: "incomplete" },
      data: { plan },
    });
    if (saved.count !== 1) {
      return null;
    }
    return tx.subscription.findUnique({
      where: { id: current.id },
      select: { id: true, plan: true, status: true },
    });
  });
  if (updated === null || updated.id === "" || updated.status !== "incomplete" || updated.plan !== plan) {
    return { error: "subscription" };
  }
  return { outcome: "confirmed", plan };
}

export async function openOwnerBusiness(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<{ businessId: string; userId: string } | { error: "session" | "forbidden" }> {
  if (
    typeof input.sessionId !== "string" ||
    !uuidPattern.test(input.sessionId) ||
    typeof input.membershipId !== "string" ||
    !uuidPattern.test(input.membershipId)
  ) {
    return { error: "session" };
  }
  const now = input.now ?? new Date();
  const sessionId = input.sessionId;
  const membershipId = input.membershipId;
  const prisma = getPrismaClient("app_api");
  return prisma.$transaction(async (tx) => {
    const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (presented === null || !sessionIsOpen(presented, now)) {
      return { error: "session" as const };
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${presented.userId}::uuid FOR UPDATE
    `;
    const current = await tx.authSession.findUnique({ where: { userId: presented.userId } });
    if (current === null || current.id !== sessionId || !sessionIsOpen(current, now)) {
      return { error: "session" as const };
    }
    const user = await tx.user.findUnique({
      where: { id: presented.userId },
      select: { accountStatus: true },
    });
    if (user === null || user.accountStatus !== "ACTIVE") {
      return { error: "session" as const };
    }
    await tx.$executeRaw`SELECT set_config('app.sign_in_user_id', ${presented.userId}, true)`;
    const role = await tx.userRole.findUnique({
      where: { id: membershipId },
      select: { userId: true, businessId: true, role: true, deactivatedAt: true },
    });
    if (role === null || role.userId !== presented.userId || role.deactivatedAt !== null) {
      return { error: "session" as const };
    }
    if (role.role !== "BUSINESS_OWNER") {
      return { error: "forbidden" as const };
    }
    return { businessId: role.businessId, userId: presented.userId };
  });
}

function sessionIsOpen(
  session: { revokedAt: Date | null; expiresAt: Date },
  now: Date,
): boolean {
  return session.revokedAt === null && session.expiresAt.getTime() > now.getTime();
}
