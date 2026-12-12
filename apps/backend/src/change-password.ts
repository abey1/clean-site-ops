import { getPrismaClient } from "@cleaning-platform/database";
import { hashPassword, verifyPassword } from "./password.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PASSWORD_HASH_LIMIT = 255;

export type PasswordChangeResult =
  | { outcome: "changed" }
  | { error: "session" | "current" | "password" };

/**
 * Replace the signed-in user's password hash.
 * The session stays open. A rejected request leaves the hash as it is.
 * Neither password is logged.
 */
export async function changePassword(input: {
  sessionId: unknown;
  currentPassword: unknown;
  newPassword: unknown;
  now?: Date;
}): Promise<PasswordChangeResult> {
  if (typeof input.sessionId !== "string" || !uuidPattern.test(input.sessionId)) {
    return { error: "session" };
  }
  if (typeof input.currentPassword !== "string" || input.currentPassword === "") {
    return { error: "current" };
  }
  if (typeof input.newPassword !== "string" || input.newPassword === "") {
    return { error: "password" };
  }
  const sessionId = input.sessionId;
  const currentPassword = input.currentPassword;
  const newPassword = input.newPassword;
  const now = input.now ?? new Date();

  return getPrismaClient("app_api").$transaction(async (tx) => {
    const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (presented === null || !sessionIsOpen(presented, now)) {
      return { error: "session" };
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${presented.userId}::uuid FOR UPDATE
    `;
    const current = await tx.authSession.findUnique({ where: { userId: presented.userId } });
    if (current === null || current.id !== sessionId || !sessionIsOpen(current, now)) {
      return { error: "session" };
    }
    const user = await tx.user.findUnique({
      where: { id: presented.userId },
      select: { accountStatus: true, passwordHash: true },
    });
    if (user === null || user.accountStatus !== "ACTIVE") {
      return { error: "session" };
    }
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      return { error: "current" };
    }
    const passwordHash = hashPassword(newPassword);
    if (passwordHash.length > PASSWORD_HASH_LIMIT) {
      return { error: "password" };
    }
    await tx.user.update({
      where: { id: presented.userId },
      data: { passwordHash },
    });
    return { outcome: "changed" };
  });
}

function sessionIsOpen(
  session: { revokedAt: Date | null; expiresAt: Date },
  now: Date,
): boolean {
  return session.revokedAt === null && session.expiresAt.getTime() > now.getTime();
}
