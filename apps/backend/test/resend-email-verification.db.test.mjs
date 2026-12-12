import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);
const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "EMAIL_VERIFICATION_LIFETIME_SECONDS"].map(
    (key) => [key, process.env[key]],
  ),
);
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient } = await import("@cleaning-platform/database");
const { hashAccountToken, issueAccountToken } = await import("../dist/account-token.js");
const { buildApp } = await import("../dist/app.js");
const { resendEmailVerification } = await import("../dist/resend-email-verification.js");
const {
  resetVerificationDelivery,
  setVerificationDelivery,
} = await import("../dist/verification-mail.js");
const {
  VERIFICATION_RESEND_ACCOUNT_LIMIT,
  VERIFICATION_RESEND_ADDRESS_LIMIT,
  allowVerificationResend,
  resetVerificationResendRateLimit,
} = await import("../dist/verification-resend-rate-limit.js");

const prisma = getPrismaClient("app_api");
const sent = [];

after(async () => {
  resetVerificationDelivery();
  resetVerificationResendRateLimit();
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "auth003-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  assert.equal(remaining, 0);
});

describe("verification resend", { timeout: 60000 }, () => {
  it("replaces the unused verification link and leaves the reset link", async () => {
    resetVerificationResendRateLimit();
    const messages = captureMail();
    const user = await createUser();
    const sessionId = await openSession(user.id);
    const previous = await issueAccountToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const reset = await issueAccountToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
    });
    process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "120";
    const started = Date.now();
    const app = buildApp(async () => {});
    const sentResponse = await resend(app, sessionId, "10.3.0.1");
    assert.equal(sentResponse.statusCode, 200);
    assert.deepEqual(sentResponse.json(), { outcome: "sent" });
    assert.equal(messages.length, 1);
    assert.equal(messages[0].to, user.email);
    const link = new URL(messages[0].link);
    const token = link.searchParams.get("token");
    assert.equal(link.pathname, "/verify-email");
    assert.equal(typeof token, "string");
    assert.ok(token);
    assert.notEqual(token, previous.token);
    assert.equal(sentResponse.body.includes(token), false);
    assert.equal(sentResponse.body.includes(previous.token), false);

    const rows = await prisma.accountToken.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    });
    const verification = rows.filter((row) => row.purpose === "EMAIL_VERIFICATION");
    const resets = rows.filter((row) => row.purpose === "PASSWORD_RESET");
    assert.equal(verification.length, 2);
    assert.equal(verification[0].revokedAt === null, false);
    assert.equal(verification[1].usedAt, null);
    assert.equal(verification[1].revokedAt, null);
    assert.equal(verification[1].tokenHash, hashAccountToken(token));
    assert.equal(Math.abs(verification[1].expiresAt.getTime() - (started + 120 * 1000)) < 5000, true);
    assert.equal(resets.length, 1);
    assert.equal(resets[0].tokenHash, hashAccountToken(reset.token));
    assert.equal(resets[0].revokedAt, null);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(stored.emailVerifiedAt, null);
    await app.close();
  });

  it("does not send or revoke when the email is verified or the session is closed", async () => {
    resetVerificationResendRateLimit();
    const messages = captureMail();
    const verified = await createUser();
    await prisma.user.update({
      where: { id: verified.id },
      data: { emailVerifiedAt: new Date() },
    });
    const verifiedSession = await openSession(verified.id);
    const live = await issueAccountToken({
      userId: verified.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const already = await resendEmailVerification({
      sessionId: verifiedSession,
      clientAddress: "10.3.0.2",
    });
    assert.deepEqual(already, { outcome: "verified" });
    assert.equal((await liveVerification(verified.id)).revokedAt, null);
    assert.equal((await liveVerification(verified.id)).tokenHash, hashAccountToken(live.token));

    const closed = await resendEmailVerification({
      sessionId: randomUUID(),
      clientAddress: "10.3.0.2",
    });
    assert.deepEqual(closed, { error: "session" });
    assert.equal(messages.length, 0);
  });

  it("stops at the limit without replacing the current link", async () => {
    resetVerificationResendRateLimit();
    captureMail();
    const user = await createUser();
    const sessionId = await openSession(user.id);
    const app = buildApp(async () => {});
    for (let attempt = 0; attempt < VERIFICATION_RESEND_ACCOUNT_LIMIT; attempt += 1) {
      const sentResponse = await resend(app, sessionId, "10.3.1.1");
      assert.equal(sentResponse.statusCode, 200);
    }
    const current = await liveVerification(user.id);
    const limited = await resend(app, sessionId, "10.3.1.1");
    assert.equal(limited.statusCode, 429);
    assert.deepEqual(limited.json(), { error: "rate" });
    const after = await liveVerification(user.id);
    assert.equal(after.id, current.id);
    assert.equal(after.revokedAt, null);
    assert.equal(await prisma.accountToken.count({
      where: { userId: user.id, purpose: "EMAIL_VERIFICATION", revokedAt: null, usedAt: null },
    }), 1);

    resetVerificationResendRateLimit();
    const other = await createUser();
    const otherSession = await openSession(other.id);
    await issueAccountToken({
      userId: other.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    for (let attempt = 0; attempt < VERIFICATION_RESEND_ADDRESS_LIMIT; attempt += 1) {
      assert.equal(allowVerificationResend(randomUUID(), "10.3.1.9", new Date()), true);
    }
    const blocked = await resend(app, otherSession, "10.3.1.9");
    assert.equal(blocked.statusCode, 429);
    assert.equal((await liveVerification(other.id)).revokedAt, null);
    await app.close();
  });

  it("leaves one unused verification token when two resends race", async () => {
    resetVerificationResendRateLimit();
    captureMail();
    const user = await createUser();
    const sessionId = await openSession(user.id);
    await issueAccountToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const results = await Promise.allSettled([
      resendEmailVerification({ sessionId, clientAddress: "10.3.2.1" }),
      resendEmailVerification({ sessionId, clientAddress: "10.3.2.2" }),
    ]);
    const sentCount = results.filter(
      (result) => result.status === "fulfilled" && result.value.outcome === "sent",
    ).length;
    assert.equal(sentCount >= 1, true);
    assert.equal(await prisma.accountToken.count({
      where: { userId: user.id, purpose: "EMAIL_VERIFICATION", revokedAt: null, usedAt: null },
    }), 1);
  });
});

function captureMail() {
  sent.length = 0;
  setVerificationDelivery((message) => {
    sent.push(message);
  });
  return sent;
}

function resend(app, sessionId, remoteAddress) {
  return app.inject({
    method: "POST",
    url: "/verify-email/resend",
    headers: { "content-type": "application/json" },
    remoteAddress,
    payload: { sessionId },
  });
}

async function createUser() {
  const id = randomUUID();
  const email = `auth003-${id}@example.test`;
  await prisma.user.create({
    data: {
      id,
      name: "Resend test",
      email,
      passwordHash: "stored",
      accountStatus: "ACTIVE",
    },
  });
  return { id, email };
}

async function openSession(userId) {
  const created = await prisma.authSession.create({
    data: {
      userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastUsedAt: new Date(),
    },
  });
  return created.id;
}

async function liveVerification(userId) {
  const row = await prisma.accountToken.findFirst({
    where: { userId, purpose: "EMAIL_VERIFICATION", usedAt: null, revokedAt: null },
  });
  if (row === null) {
    throw new Error("Expected one unused verification token.");
  }
  return row;
}

function adminCleanup() {
  execFileSync(
    "docker",
    [
      "exec",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `DO $$
DECLARE
  ids uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'auth003-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'auth003-%@example.test') THEN
    RAISE EXCEPTION 'auth003 users remain';
  END IF;
END $$;`,
    ],
    { stdio: "pipe" },
  );
}

function readEnvFile(filePath) {
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    values[trimmed.slice(0, separator)] = trimmed.slice(separator + 1);
  }
  return values;
}
