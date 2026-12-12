import { AccountTokenPurpose, getPrismaClient } from "@cleaning-platform/database";
import { consumeAccountToken, hashAccountToken } from "./account-token.js";
import { allowPasswordResetConfirm } from "./confirm-password-reset-rate-limit.js";
import { hashPassword } from "./password.js";

const PASSWORD_HASH_LIMIT = 255;

export type PasswordResetConfirmResult =
  | { outcome: "reset" }
  | { error: "token" | "password" | "rate" };

/**
 * Replace the password for one unused reset token and revoke the open session.
 * A rejected token does not change the password or the session.
 * The raw token and the password are not logged.
 */
export async function confirmPasswordReset(input: {
  token: unknown;
  password: unknown;
  clientAddress: string;
  now?: Date;
}): Promise<PasswordResetConfirmResult> {
  if (typeof input.token !== "string" || input.token.trim() === "") {
    return { error: "token" };
  }
  if (typeof input.password !== "string" || input.password === "") {
    return { error: "password" };
  }
  const token = input.token.trim();
  const now = input.now ?? new Date();
  const clientAddress = input.clientAddress.trim() === "" ? "unknown" : input.clientAddress.trim();
  if (!allowPasswordResetConfirm(hashAccountToken(token), clientAddress, now)) {
    return { error: "rate" };
  }

  const passwordHash = hashPassword(input.password);
  if (passwordHash.length > PASSWORD_HASH_LIMIT) {
    return { error: "password" };
  }

  const prisma = getPrismaClient("app_api");
  return prisma.$transaction(async (tx) => {
    const consumed = await consumeAccountToken(
      {
        token,
        purpose: AccountTokenPurpose.PASSWORD_RESET,
        consumedAt: now,
      },
      tx,
    );
    if (consumed === null) {
      return { error: "token" };
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${consumed.userId}::uuid FOR UPDATE
    `;
    await tx.user.update({
      where: { id: consumed.userId },
      data: { passwordHash },
    });
    await tx.authSession.updateMany({
      where: { userId: consumed.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return { outcome: "reset" };
  });
}
