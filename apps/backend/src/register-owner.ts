import { randomUUID } from "node:crypto";
import { isPlanCode, type PlanCode } from "@cleaning-platform/billing";
import {
  AccountTokenPurpose,
  verifiedBusinessId,
  withBusinessContext,
} from "@cleaning-platform/database";
import { issueAccountToken } from "./account-token.js";
import { createDefaultNotificationPreferences } from "./notification-catalogue.js";
import { hashPassword } from "./password.js";
import { readWholeNumber } from "./settings.js";
import {
  deliverVerificationMail,
  verificationLink,
  verificationPublicOrigin,
} from "./verification-mail.js";

export type RegisterOwnerInput = {
  plan: unknown;
  name: unknown;
  email: unknown;
  password: unknown;
  legalName: unknown;
  businessEmail: unknown;
  timezone: unknown;
};

export type RegisterOwnerResult =
  | { outcome: "registered" }
  | { outcome: "registered"; verification: "unsent" }
  | { error: "plan" | "registration" | "email" };

/**
 * Create the owner and the business in one transaction.
 * A failure rolls the transaction back, so no User is left without a membership.
 */
export async function registerOwner(input: RegisterOwnerInput): Promise<RegisterOwnerResult> {
  if (typeof input.plan !== "string" || !isPlanCode(input.plan)) {
    return { error: "plan" };
  }
  const plan: PlanCode = input.plan;
  const fields = registrationFields(input);
  if (fields === null) {
    return { error: "registration" };
  }
  const passwordHash = hashPassword(fields.password);
  if (passwordHash.length > 255) {
    return { error: "registration" };
  }
  const businessId = randomUUID();
  const userId = randomUUID();
  let committed: RegisterOwnerResult;
  try {
    committed = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      const existing = await tx.user.findFirst({
        where: { email: { equals: fields.email, mode: "insensitive" } },
        select: { id: true },
      });
      if (existing !== null) {
        return { error: "email" };
      }
      await tx.user.create({
        data: {
          id: userId,
          name: fields.name,
          email: fields.email,
          passwordHash,
          accountStatus: "ACTIVE",
        },
      });
      await tx.business.create({
        data: {
          id: businessId,
          legalName: fields.legalName,
          businessEmail: fields.businessEmail,
          timezone: fields.timezone,
          status: "ACTIVE",
        },
      });
      await tx.userRole.create({
        data: { userId, businessId, role: "BUSINESS_OWNER" },
      });
      await createDefaultNotificationPreferences(tx, userId, businessId);
      await tx.businessOwnerProfile.create({
        data: { userId, businessId, isPrimaryOwner: true },
      });
      await tx.subscription.create({
        data: { businessId, plan, status: "incomplete" },
      });
      return { outcome: "registered" };
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      return { error: "email" };
    }
    throw error;
  }
  if (!("outcome" in committed)) {
    return committed;
  }
  try {
    await sendOwnerVerification(userId, fields.email);
  } catch {
    return { outcome: "registered", verification: "unsent" };
  }
  return { outcome: "registered" };
}

/** Issue the verification token only after the owner transaction has committed. */
async function sendOwnerVerification(userId: string, email: string): Promise<void> {
  const issued = await issueAccountToken({
    userId,
    purpose: AccountTokenPurpose.EMAIL_VERIFICATION,
    lifetimeSeconds: readWholeNumber(
      process.env["EMAIL_VERIFICATION_LIFETIME_SECONDS"],
      "EMAIL_VERIFICATION_LIFETIME_SECONDS",
    ),
  });
  await deliverVerificationMail({
    to: email,
    link: verificationLink(verificationPublicOrigin(), issued.token),
  });
}

function registrationFields(input: RegisterOwnerInput): {
  name: string;
  email: string;
  password: string;
  legalName: string;
  businessEmail: string;
  timezone: string;
} | null {
  const name = boundedText(input.name, 160);
  const email = emailAddress(input.email);
  const legalName = boundedText(input.legalName, 200);
  const businessEmail = emailAddress(input.businessEmail);
  const timezone = timeZone(input.timezone);
  if (
    name === null ||
    email === null ||
    typeof input.password !== "string" ||
    input.password === "" ||
    legalName === null ||
    businessEmail === null ||
    timezone === null
  ) {
    return null;
  }
  return { name, email, password: input.password, legalName, businessEmail, timezone };
}

function boundedText(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > limit) return null;
  return trimmed;
}

function emailAddress(value: unknown): string | null {
  const email = boundedText(value, 254);
  if (email === null || !email.includes("@") || email.includes(" ")) return null;
  return email;
}

function timeZone(value: unknown): string | null {
  const zone = boundedText(value, 64);
  if (zone === null) return null;
  try {
    Intl.DateTimeFormat("en-AU", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
