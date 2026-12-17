import { AccountTokenPurpose, getPrismaClient } from "@cleaning-platform/database";
import { issueAccountToken } from "./account-token.js";
import { readWholeNumber } from "./settings.js";
import {
  deliverVerificationMail,
  verificationLink,
  verificationPublicOrigin,
} from "./verification-mail.js";
import { allowVerificationResend } from "./verification-resend-rate-limit.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type VerificationResendResult =
  | { outcome: "sent" }
  | { outcome: "verified" }
  | { error: "session" | "rate" };

/**
 * Send a new verification link for the signed-in account.
 * The previous unused verification token is revoked with the new one.
 * A refused request does not change the current link. The raw token is not logged.
 */
export async function resendEmailVerification(input: {
  sessionId: unknown;
  clientAddress: string;
  now?: Date;
}): Promise<VerificationResendResult> {
  if (typeof input.sessionId !== "string" || !uuidPattern.test(input.sessionId)) {
    return { error: "session" };
  }
  const sessionId = input.sessionId;
  const now = input.now ?? new Date();
  const clientAddress = input.clientAddress.trim() === "" ? "unknown" : input.clientAddress.trim();
  const prisma = getPrismaClient("app_api");
  const prepared = await prisma.$transaction(async (tx) => {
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
      select: { accountStatus: true, email: true, emailVerifiedAt: true },
    });
    if (user === null || user.accountStatus !== "ACTIVE") {
      return { error: "session" as const };
    }
    if (user.emailVerifiedAt !== null) {
      return { outcome: "verified" as const };
    }
    if (!allowVerificationResend(presented.userId, clientAddress, now)) {
      return { error: "rate" as const };
    }
    const issued = await issueAccountToken(
      {
        userId: presented.userId,
        purpose: AccountTokenPurpose.EMAIL_VERIFICATION,
        lifetimeSeconds: readWholeNumber(
          process.env["EMAIL_VERIFICATION_LIFETIME_SECONDS"],
          "EMAIL_VERIFICATION_LIFETIME_SECONDS",
        ),
        issuedAt: now,
      },
      tx,
    );
    return {
      outcome: "issued" as const,
      to: user.email,
      token: issued.token,
    };
  });
  if (prepared.outcome !== "issued") {
    return prepared;
  }
  try {
    await deliverVerificationMail({
      to: prepared.to,
      link: verificationLink(verificationPublicOrigin(), prepared.token),
    });
  } catch {
    // The token is already stored. A later resend can try the message again.
  }
  return { outcome: "sent" };
}

function sessionIsOpen(
  session: { revokedAt: Date | null; expiresAt: Date },
  now: Date,
): boolean {
  return session.revokedAt === null && session.expiresAt.getTime() > now.getTime();
}
