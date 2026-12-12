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
const { issueAccountToken } = await import("../dist/account-token.js");
const { buildApp } = await import("../dist/app.js");
const { confirmEmailVerification } = await import("../dist/confirm-email-verification.js");

const prisma = getPrismaClient("app_api");

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "auth002-", mode: "insensitive" } },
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

describe("email verification", { timeout: 60000 }, () => {
  it("sets emailVerifiedAt once and leaves the issued expiry unchanged", async () => {
    const user = await createUser();
    const issued = await issueAccountToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const before = await tokenRow(user.id, "EMAIL_VERIFICATION");
    process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "60";
    const app = buildApp(async () => {});
    const verified = await confirm(app, issued.token);
    assert.equal(verified.statusCode, 200);
    assert.deepEqual(verified.json(), { outcome: "verified" });
    assert.equal(verified.body.includes(issued.token), false);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.notEqual(stored.emailVerifiedAt, null);
    assert.equal(await prisma.authSession.count({ where: { userId: user.id } }), 0);
    const used = await tokenRow(user.id, "EMAIL_VERIFICATION");
    assert.notEqual(used.usedAt, null);
    assert.equal(used.expiresAt.toISOString(), before.expiresAt.toISOString());
    assert.equal(JSON.stringify(used).includes(issued.token), false);

    const again = await confirm(app, issued.token);
    assert.equal(again.statusCode, 400);
    assert.deepEqual(again.json(), { error: "token" });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(after.emailVerifiedAt?.toISOString(), stored.emailVerifiedAt?.toISOString());
    await app.close();
  });

  it("rejects an expired, revoked, or password-reset token without verifying the email", async () => {
    const expiredUser = await createUser();
    const expired = await issueAccountToken({
      userId: expiredUser.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 1,
      issuedAt: new Date(Date.now() - 5000),
    });
    const revokedUser = await createUser();
    const revoked = await issueAccountToken({
      userId: revokedUser.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    await prisma.accountToken.updateMany({
      where: { userId: revokedUser.id, purpose: "EMAIL_VERIFICATION", usedAt: null },
      data: { revokedAt: new Date() },
    });
    const resetUser = await createUser();
    const reset = await issueAccountToken({
      userId: resetUser.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
    });
    const app = buildApp(async () => {});

    for (const token of [expired.token, revoked.token, reset.token, ""]) {
      const rejected = await confirm(app, token);
      assert.equal(rejected.statusCode, 400);
      assert.deepEqual(rejected.json(), { error: "token" });
      assert.equal(rejected.body.includes(token), token === "");
    }
    for (const userId of [expiredUser.id, revokedUser.id, resetUser.id]) {
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      assert.equal(user.emailVerifiedAt, null);
    }
    assert.equal((await tokenRow(resetUser.id, "PASSWORD_RESET")).usedAt, null);
    await app.close();
  });

  it("lets one of two concurrent confirms succeed", async () => {
    const user = await createUser();
    const issued = await issueAccountToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const [first, second] = await Promise.all([
      confirmEmailVerification({ token: issued.token }),
      confirmEmailVerification({ token: issued.token }),
    ]);
    const outcomes = [first, second].map((result) => ("outcome" in result ? result.outcome : result.error));
    assert.deepEqual(outcomes.sort(), ["token", "verified"]);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.notEqual(stored.emailVerifiedAt, null);
    assert.equal(await prisma.accountToken.count({ where: { userId: user.id, usedAt: { not: null } } }), 1);
  });
});

function confirm(app, token) {
  return app.inject({
    method: "POST",
    url: "/verify-email",
    headers: { "content-type": "application/json" },
    payload: { token },
  });
}

async function createUser() {
  const id = randomUUID();
  const email = `auth002-${id}@example.test`;
  await prisma.user.create({
    data: {
      id,
      name: "Verification test",
      email,
      passwordHash: "stored",
      accountStatus: "ACTIVE",
    },
  });
  return { id, email };
}

async function tokenRow(userId, purpose) {
  const row = await prisma.accountToken.findFirst({
    where: { userId, purpose },
    orderBy: { createdAt: "desc" },
  });
  if (row === null) {
    throw new Error("Expected the account token row to remain.");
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'auth002-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'auth002-%@example.test') THEN
    RAISE EXCEPTION 'auth002 users remain';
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
