import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);
const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient } = await import("@cleaning-platform/database");
const { issueAccountToken } = await import("../dist/account-token.js");
const { buildApp } = await import("../dist/app.js");
const { resetPasswordResetConfirmLimit, PASSWORD_RESET_CONFIRM_ADDRESS_LIMIT, PASSWORD_RESET_CONFIRM_TOKEN_LIMIT } =
  await import("../dist/confirm-password-reset-rate-limit.js");
const { hashPassword, verifyPassword } = await import("../dist/password.js");

const createdUsers = [];
const oldPassword = "old-password";
const newPassword = "new-password";

after(async () => {
  resetPasswordResetConfirmLimit();
  deleteFixtures();
  const remaining = await getPrismaClient("app_api").user.count({
    where: { email: { startsWith: "auth008-" } },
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

describe("password reset confirm", { timeout: 30000 }, () => {
  it("replaces the password once and leaves a bad token unused", async () => {
    resetPasswordResetConfirmLimit();
    const user = await createUser();
    const sessionId = await openSession(user.id);
    const issued = await issueAccountToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
    });
    const app = buildApp(async () => {});

    const reset = await confirm(app, issued.token, newPassword, "10.8.0.1");
    assert.equal(reset.statusCode, 200);
    assert.deepEqual(reset.json(), { outcome: "reset" });
    assert.equal(reset.body.includes(issued.token), false);
    assert.equal(reset.body.includes(newPassword), false);
    const stored = await passwordHash(user.id);
    assert.equal(verifyPassword(newPassword, stored), true);
    assert.equal(verifyPassword(oldPassword, stored), false);
    assert.equal(stored.includes(newPassword), false);
    const revokedAt = (await sessionRow(sessionId)).revokedAt;
    assert.notEqual(revokedAt, null);
    const used = await tokenRow(user.id, "PASSWORD_RESET");
    assert.notEqual(used.usedAt, null);

    const again = await confirm(app, issued.token, "another-password", "10.8.0.2");
    assert.equal(again.statusCode, 400);
    assert.deepEqual(again.json(), { error: "token" });
    assert.equal(await passwordHash(user.id), stored);
    assert.equal((await sessionRow(sessionId)).revokedAt?.toISOString(), revokedAt?.toISOString());

    const expired = await issueAccountToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
      issuedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    });
    const expiredResult = await confirm(app, expired.token, "expired-password", "10.8.0.3");
    assert.equal(expiredResult.statusCode, 400);
    assert.deepEqual(expiredResult.json(), { error: "token" });

    const revoked = await issueAccountToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
    });
    await getPrismaClient("app_api").accountToken.update({
      where: { tokenHash: (await liveReset(user.id)).tokenHash },
      data: { revokedAt: new Date() },
    });
    const revokedResult = await confirm(app, revoked.token, "revoked-password", "10.8.0.4");
    assert.equal(revokedResult.statusCode, 400);
    assert.deepEqual(revokedResult.json(), { error: "token" });

    const verification = await issueAccountToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const wrongPurpose = await confirm(app, verification.token, "purpose-password", "10.8.0.5");
    assert.equal(wrongPurpose.statusCode, 400);
    assert.deepEqual(wrongPurpose.json(), { error: "token" });
    assert.equal((await tokenRow(user.id, "EMAIL_VERIFICATION")).usedAt, null);
    assert.equal(await passwordHash(user.id), stored);
    assert.equal((await sessionRow(sessionId)).revokedAt?.toISOString(), revokedAt?.toISOString());

    const blank = await confirm(app, issued.token, "", "10.8.0.6");
    assert.equal(blank.statusCode, 400);
    assert.deepEqual(blank.json(), { error: "password" });
    await app.close();
  });

  it("consumes one token when two confirms run together", async () => {
    resetPasswordResetConfirmLimit();
    const user = await createUser();
    await openSession(user.id);
    const issued = await issueAccountToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
    });
    const app = buildApp(async () => {});
    const [first, second] = await Promise.all([
      confirm(app, issued.token, "alpha-password", "10.8.1.1"),
      confirm(app, issued.token, "beta-password", "10.8.1.2"),
    ]);
    const statuses = [first.statusCode, second.statusCode].sort((left, right) => left - right);
    assert.deepEqual(statuses, [200, 400]);
    const stored = await passwordHash(user.id);
    const matchesAlpha = verifyPassword("alpha-password", stored);
    const matchesBeta = verifyPassword("beta-password", stored);
    assert.equal(matchesAlpha === matchesBeta, false);
    assert.equal(matchesAlpha || matchesBeta, true);
    const resets = await getPrismaClient("app_api").accountToken.findMany({
      where: { userId: user.id, purpose: "PASSWORD_RESET" },
    });
    assert.equal(resets.length, 1);
    assert.notEqual(resets[0].usedAt, null);
    const session = await getPrismaClient("app_api").authSession.findUnique({ where: { userId: user.id } });
    assert.notEqual(session?.revokedAt, null);
    await app.close();
  });

  it("returns the same limit for a valid and an invalid token", async () => {
    resetPasswordResetConfirmLimit();
    const user = await createUser();
    const issued = await issueAccountToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      lifetimeSeconds: 3600,
    });
    const before = await passwordHash(user.id);
    const app = buildApp(async () => {});
    const fake = `auth008-fake-${user.id}`;
    for (let attempt = 0; attempt < PASSWORD_RESET_CONFIRM_TOKEN_LIMIT; attempt += 1) {
      const rejected = await confirm(app, fake, newPassword, `10.8.2.${attempt}`);
      assert.equal(rejected.statusCode, 400);
      assert.deepEqual(rejected.json(), { error: "token" });
    }
    const limitedFake = await confirm(app, fake, newPassword, "10.8.2.50");
    assert.equal(limitedFake.statusCode, 429);
    assert.deepEqual(limitedFake.json(), { error: "rate" });

    for (let attempt = 0; attempt < PASSWORD_RESET_CONFIRM_ADDRESS_LIMIT; attempt += 1) {
      const rejected = await confirm(app, `${fake}-${attempt}`, newPassword, "10.8.3.1");
      assert.equal(rejected.statusCode, 400);
    }
    const limitedReal = await confirm(app, issued.token, newPassword, "10.8.3.1");
    assert.equal(limitedReal.statusCode, 429);
    assert.deepEqual(limitedReal.json(), limitedFake.json());
    assert.equal(await passwordHash(user.id), before);
    assert.equal((await liveReset(user.id)).usedAt, null);
    assert.equal((await liveReset(user.id)).revokedAt, null);
    await app.close();
  });
});

function confirm(app, token, password, remoteAddress) {
  return app.inject({
    method: "POST",
    url: "/password-reset/confirm",
    headers: { "content-type": "application/json" },
    remoteAddress,
    payload: { token, password },
  });
}

async function createUser() {
  const id = randomUUID();
  const email = `auth008-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Password confirm test",
      email,
      passwordHash: hashPassword(oldPassword),
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function openSession(userId) {
  const created = await getPrismaClient("app_api").authSession.create({
    data: {
      userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastUsedAt: new Date(),
    },
  });
  return created.id;
}

async function passwordHash(userId) {
  const user = await getPrismaClient("app_api").user.findUnique({ where: { id: userId } });
  if (user?.passwordHash == null) {
    throw new Error("Expected a stored password hash.");
  }
  return user.passwordHash;
}

async function sessionRow(sessionId) {
  const session = await getPrismaClient("app_api").authSession.findUnique({ where: { id: sessionId } });
  if (session === null) {
    throw new Error("Expected the session row to remain.");
  }
  return session;
}

async function tokenRow(userId, purpose) {
  const row = await getPrismaClient("app_api").accountToken.findFirst({
    where: { userId, purpose },
    orderBy: { createdAt: "desc" },
  });
  if (row === null) {
    throw new Error("Expected the account token row to remain.");
  }
  return row;
}

async function liveReset(userId) {
  const row = await getPrismaClient("app_api").accountToken.findFirst({
    where: { userId, purpose: "PASSWORD_RESET", usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (row === null) {
    throw new Error("Expected a live reset token.");
  }
  return row;
}

function deleteFixtures() {
  const userIds = createdUsers.filter((userId) => uuidPattern.test(userId));
  if (userIds.length === 0) {
    return;
  }
  const list = userIds.map((userId) => `'${userId}'`).join(", ");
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
      `DELETE FROM "AuthSession" WHERE "userId" IN (${list}); DELETE FROM "AccountToken" WHERE "userId" IN (${list}); DELETE FROM "User" WHERE id IN (${list});`,
    ],
    { stdio: "pipe" },
  );
}

function readEnvFile(path) {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}
