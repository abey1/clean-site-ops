import { AccountTokenPurpose, getPrismaClient } from "@cleaning-platform/database";
import { consumeAccountToken } from "./account-token.js";

export type EmailVerificationResult = { outcome: "verified" } | { error: "token" };

/**
 * Mark the account email verified for one unused verification token.
 * A rejected token does not set emailVerifiedAt.
 * The raw token is not logged.
 */
export async function confirmEmailVerification(input: {
  token: unknown;
  now?: Date;
}): Promise<EmailVerificationResult> {
  if (typeof input.token !== "string" || input.token.trim() === "") {
    return { error: "token" };
  }
  const token = input.token.trim();
  const now = input.now ?? new Date();
  return getPrismaClient("app_api").$transaction(async (tx) => {
    const consumed = await consumeAccountToken(
      {
        token,
        purpose: AccountTokenPurpose.EMAIL_VERIFICATION,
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
      data: { emailVerifiedAt: now },
    });
    return { outcome: "verified" };
  });
}
