import { AccountTokenPurpose, getPrismaClient } from "@cleaning-platform/database";
import { issueAccountToken } from "./account-token.js";
import {
  deliverPasswordResetMail,
  passwordResetLink,
  passwordResetPublicOrigin,
} from "./password-reset-mail.js";
import { allowPasswordResetAttempt } from "./password-reset-rate-limit.js";
import { readWholeNumber } from "./settings.js";

export type PasswordResetRequestResult =
  | { outcome: "accepted" }
  | { error: "email" | "rate" };

/**
 * Ask for a password-reset link.
 * An unknown email gets the same accepted result and creates no token.
 * The raw token is returned only to the mail sender.
 */
export async function requestPasswordReset(input: {
  email: unknown;
  clientAddress: string;
  now?: Date;
}): Promise<PasswordResetRequestResult> {
  if (typeof input.email !== "string") {
    return { error: "email" };
  }
  const email = input.email.trim().toLowerCase();
  if (email === "" || email.length > 254) {
    return { error: "email" };
  }
  const now = input.now ?? new Date();
  const clientAddress = input.clientAddress.trim() === "" ? "unknown" : input.clientAddress.trim();
  if (!allowPasswordResetAttempt(email, clientAddress, now)) {
    return { error: "rate" };
  }

  const user = await getPrismaClient("app_api").user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  if (user === null) {
    return { outcome: "accepted" };
  }

  const issued = await issueAccountToken({
    userId: user.id,
    purpose: AccountTokenPurpose.PASSWORD_RESET,
    lifetimeSeconds: readWholeNumber(
      process.env["PASSWORD_RESET_LIFETIME_SECONDS"],
      "PASSWORD_RESET_LIFETIME_SECONDS",
    ),
    issuedAt: now,
  });
  try {
    await deliverPasswordResetMail({
      to: email,
      link: passwordResetLink(passwordResetPublicOrigin(), issued.token),
    });
  } catch {
    // The response stays accepted so a failed send does not reveal that the email exists.
  }
  return { outcome: "accepted" };
}
