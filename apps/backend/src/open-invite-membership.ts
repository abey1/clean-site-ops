import { getPrismaClient } from "@cleaning-platform/database";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const inviteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

/**
 * The signed-in owner, supervisor, or receptionist for an invitation action.
 * The business id comes from the membership, not from the request body.
 */
export async function openInviteMembership(
  sessionId: unknown,
  membershipId: unknown,
  now: Date,
  allowedRoles: readonly string[] = inviteRoles,
): Promise<
  { businessId: string; userId: string; role: string } | { error: "session" | "forbidden" }
> {
  if (
    typeof sessionId !== "string" ||
    !uuidPattern.test(sessionId) ||
    typeof membershipId !== "string" ||
    !uuidPattern.test(membershipId)
  ) {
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
    await tx.$executeRaw`SELECT set_config('app.sign_in_user_id', ${presented.userId}, true)`;
    const role = await tx.userRole.findUnique({
      where: { id: membershipId },
      select: { userId: true, businessId: true, role: true, deactivatedAt: true },
    });
    if (role === null || role.userId !== presented.userId || role.deactivatedAt !== null) {
      return { error: "session" as const };
    }
    if (!allowedRoles.includes(role.role)) {
      return { error: "forbidden" as const };
    }
    return { businessId: role.businessId, userId: presented.userId, role: role.role };
  });
}
