import { getPrismaClient } from "@cleaning-platform/database";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Revoke the session the caller presented. An unknown or already revoked id
 * changes nothing, including a newer session that replaced it.
 */
export async function logOut(sessionId: string): Promise<{ outcome: "logged-out" }> {
  if (!uuidPattern.test(sessionId)) {
    return { outcome: "logged-out" };
  }
  const prisma = getPrismaClient("app_api");
  await prisma.$transaction(async (tx) => {
    const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (presented === null || presented.revokedAt !== null) {
      return;
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${presented.userId}::uuid FOR UPDATE
    `;
    const current = await tx.authSession.findUnique({ where: { userId: presented.userId } });
    if (current === null || current.id !== sessionId || current.revokedAt !== null) {
      return;
    }
    await tx.authSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
  });
  return { outcome: "logged-out" };
}
