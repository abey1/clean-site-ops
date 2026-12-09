import { createHash, randomBytes } from "node:crypto";
import {
  AccountTokenPurpose,
  getPrismaClient,
  type Prisma,
} from "@cleaning-platform/database";

const TOKEN_BYTES = 32;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AccountTokenLifetimes = {
  emailVerificationLifetimeSeconds: number;
  passwordResetLifetimeSeconds: number;
};

export type IssuedAccountToken = {
  token: string;
  userId: string;
  purpose: AccountTokenPurpose;
  expiresAt: Date;
};

export type ConsumedAccountToken = {
  userId: string;
};

/**
 * The lifetime in force for this purpose.
 * Invitation lifetime stays on Invitation and is not accepted here.
 */
export function accountTokenLifetimeSeconds(
  purpose: AccountTokenPurpose,
  lifetimes: AccountTokenLifetimes,
): number {
  assertPurpose(purpose);
  if (purpose === AccountTokenPurpose.EMAIL_VERIFICATION) {
    return lifetimes.emailVerificationLifetimeSeconds;
  }
  return lifetimes.passwordResetLifetimeSeconds;
}

/** 32 cryptographically random bytes, encoded so the value can travel in a link. */
export function createAccountToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** SHA-256 hex digest. The raw token is not recoverable from this value. */
export function hashAccountToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * expiresAt is fixed from the lifetime passed at issue time.
 * A later change to the environment value does not rewrite the row.
 */
export function accountTokenExpiresAt(lifetimeSeconds: number, issuedAt: Date): Date {
  if (!Number.isInteger(lifetimeSeconds) || lifetimeSeconds < 1) {
    throw new Error("Account token lifetime must be a positive whole number of seconds.");
  }
  return new Date(issuedAt.getTime() + lifetimeSeconds * 1000);
}

/**
 * Store a new hashed token and revoke the previous unused token for the same user and purpose.
 * Both writes are one transaction. The partial unique index rejects a second live row.
 * The returned token is the only copy of the raw value.
 */
export async function issueAccountToken(
  input: {
    userId: string;
    purpose: AccountTokenPurpose;
    lifetimeSeconds: number;
    issuedAt?: Date;
  },
  tx?: Prisma.TransactionClient,
): Promise<IssuedAccountToken> {
  assertUserId(input.userId);
  assertPurpose(input.purpose);
  const issuedAt = input.issuedAt ?? new Date();
  const expiresAt = accountTokenExpiresAt(input.lifetimeSeconds, issuedAt);
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  const write = async (tx: Prisma.TransactionClient) => {
    await tx.accountToken.updateMany({
      where: {
        userId: input.userId,
        purpose: input.purpose,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: issuedAt },
    });
    try {
      await tx.accountToken.create({
        data: {
          userId: input.userId,
          purpose: input.purpose,
          tokenHash,
          expiresAt,
        },
      });
    } catch {
      throw new Error("The account token could not be issued.");
    }
  };
  await runOnAccountTokenDb(tx, write);
  return {
    token,
    userId: input.userId,
    purpose: input.purpose,
    expiresAt,
  };
}

/**
 * One conditional update. A second use, a revoked token, an expired token,
 * or the wrong purpose matches no row.
 */
export async function consumeAccountToken(
  input: {
    token: string;
    purpose: AccountTokenPurpose;
    consumedAt?: Date;
  },
  tx?: Prisma.TransactionClient,
): Promise<ConsumedAccountToken | null> {
  assertPurpose(input.purpose);
  if (input.token === "") {
    return null;
  }
  const consumedAt = input.consumedAt ?? new Date();
  const tokenHash = hashAccountToken(input.token);
  const purposeSql =
    input.purpose === AccountTokenPurpose.EMAIL_VERIFICATION
      ? "EMAIL_VERIFICATION"
      : "PASSWORD_RESET";
  const consume = async (tx: Prisma.TransactionClient) => {
    let rows: Array<{ userId: string }>;
    try {
      rows = await tx.$queryRaw<Array<{ userId: string }>>`
        UPDATE "AccountToken"
        SET "usedAt" = ${consumedAt}
        WHERE "tokenHash" = ${tokenHash}
          AND "purpose" = ${purposeSql}::"AccountTokenPurpose"
          AND "usedAt" IS NULL
          AND "revokedAt" IS NULL
          AND "expiresAt" > ${consumedAt}
        RETURNING "userId"
      `;
    } catch {
      throw new Error("The account token could not be consumed.");
    }
    const userId = rows[0]?.userId;
    if (rows.length !== 1 || userId === undefined) {
      return null;
    }
    return { userId };
  };
  return runOnAccountTokenDb(tx, consume);
}

async function runOnAccountTokenDb<T>(
  tx: Prisma.TransactionClient | undefined,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (tx === undefined) {
    return getPrismaClient("app_api").$transaction(run);
  }
  return run(tx);
}

function assertPurpose(purpose: AccountTokenPurpose): void {
  if (
    purpose !== AccountTokenPurpose.EMAIL_VERIFICATION &&
    purpose !== AccountTokenPurpose.PASSWORD_RESET
  ) {
    throw new Error(
      "Account token purpose must be EMAIL_VERIFICATION or PASSWORD_RESET.",
    );
  }
}

function assertUserId(userId: string): void {
  if (!uuidPattern.test(userId) || userId === "00000000-0000-0000-0000-000000000000") {
    throw new Error("Account token user id must be a non-nil UUID.");
  }
}
