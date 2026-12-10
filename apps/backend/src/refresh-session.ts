import { getPrismaClient } from "@cleaning-platform/database";
import { issueAccessToken, type AccessToken } from "./access-token.js";
import { SESSION_LIFETIME_MS } from "./sign-in.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RefreshResult = { error: "session" } | AccessToken;

/**
 * Extend the session named by the refresh cookie and issue a short access token.
 * A missing, revoked, expired, or inactive account leaves the session unchanged.
 */
export async function refreshSession(
  sessionId: string | null,
  signingKey: string,
  now = new Date(),
): Promise<RefreshResult> {
  if (sessionId === null || !uuidPattern.test(sessionId)) {
    return { error: "session" };
  }
  const prisma = getPrismaClient("app_api");
  const extended = await prisma.$transaction(async (tx) => {
    const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (presented === null) {
      return null;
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
      return null;
    }
    const user = await tx.user.findUnique({
      where: { id: current.userId },
      select: { accountStatus: true },
    });
    if (user === null || user.accountStatus !== "ACTIVE") {
      return null;
    }
    const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
    await tx.authSession.update({
      where: { id: sessionId },
      data: { expiresAt, lastUsedAt: now },
    });
    return sessionId;
  });
  if (extended === null) {
    return { error: "session" };
  }
  return issueAccessToken(extended, signingKey, now);
}
