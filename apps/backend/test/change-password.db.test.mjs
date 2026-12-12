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
const { buildApp } = await import("../dist/app.js");
const { hashPassword, verifyPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const createdUsers = [];
const currentPassword = "current-password";
const nextPassword = "next-password";

after(async () => {
  deleteFixtures();
  const remaining = await getPrismaClient("app_api").user.count({
    where: { email: { startsWith: "auth009-" } },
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

describe("password change", { timeout: 30000 }, () => {
  it("stores a new hash and leaves the session open", async () => {
    const user = await createUser("ACTIVE");
    const session = await openSession(user.id);
    const app = buildApp(async () => {});

    const wrong = await change(app, session.id, "wrong-password", nextPassword);
    assert.equal(wrong.statusCode, 400);
    assert.deepEqual(wrong.json(), { error: "current" });
    assert.equal(verifyPassword(currentPassword, await passwordHash(user.id)), true);

    const blank = await change(app, session.id, currentPassword, "");
    assert.equal(blank.statusCode, 400);
    assert.deepEqual(blank.json(), { error: "password" });

    const changed = await change(app, session.id, currentPassword, nextPassword);
    assert.equal(changed.statusCode, 200);
    assert.deepEqual(changed.json(), { outcome: "changed" });
    assert.equal(changed.body.includes(currentPassword), false);
    assert.equal(changed.body.includes(nextPassword), false);
    const stored = await passwordHash(user.id);
    assert.equal(verifyPassword(nextPassword, stored), true);
    assert.equal(verifyPassword(currentPassword, stored), false);
    assert.equal(stored.includes(nextPassword), false);
    const open = await sessionRow(session.id);
    assert.equal(open.revokedAt, null);
    assert.equal(open.expiresAt.toISOString(), session.expiresAt.toISOString());

    const signedIn = await signIn({ email: user.email, password: nextPassword });
    assert.deepEqual(signedIn, { outcome: "no-membership" });
    const rejected = await signIn({ email: user.email, password: currentPassword });
    assert.deepEqual(rejected, { error: "credentials" });
    await app.close();
  });

  it("rejects a closed session without changing the hash", async () => {
    const user = await createUser("ACTIVE");
    const session = await openSession(user.id);
    const before = await passwordHash(user.id);
    const app = buildApp(async () => {});

    await getPrismaClient("app_api").authSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date("2020-01-01T00:00:00.000Z") },
    });
    const expired = await change(app, session.id, currentPassword, nextPassword);
    assert.equal(expired.statusCode, 401);
    assert.deepEqual(expired.json(), { error: "session" });

    await getPrismaClient("app_api").authSession.update({
      where: { id: session.id },
      data: { expiresAt: session.expiresAt, revokedAt: new Date("2026-12-12T00:00:00.000Z") },
    });
    const revoked = await change(app, session.id, currentPassword, nextPassword);
    assert.equal(revoked.statusCode, 401);
    assert.equal((await sessionRow(session.id)).revokedAt?.toISOString(), "2026-12-12T00:00:00.000Z");

    await getPrismaClient("app_api").user.update({
      where: { id: user.id },
      data: { accountStatus: "SUSPENDED" },
    });
    await getPrismaClient("app_api").authSession.update({
      where: { id: session.id },
      data: { revokedAt: null },
    });
    const suspended = await change(app, session.id, currentPassword, nextPassword);
    assert.equal(suspended.statusCode, 401);
    assert.deepEqual(suspended.json(), { error: "session" });

    const missing = await change(app, randomUUID(), currentPassword, nextPassword);
    assert.equal(missing.statusCode, 401);
    assert.equal(await passwordHash(user.id), before);
    await app.close();
  });
});

function change(app, sessionId, current, next) {
  return app.inject({
    method: "POST",
    url: "/password-change",
    headers: { "content-type": "application/json" },
    payload: { sessionId, currentPassword: current, newPassword: next },
  });
}

async function createUser(accountStatus) {
  const id = randomUUID();
  const email = `auth009-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Password change test",
      email,
      passwordHash: hashPassword(currentPassword),
      accountStatus,
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function openSession(userId) {
  return getPrismaClient("app_api").authSession.create({
    data: {
      userId,
      expiresAt: new Date("2026-12-12T12:00:00.000Z"),
      lastUsedAt: new Date("2026-12-12T00:00:00.000Z"),
    },
  });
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
      `DELETE FROM "AuthSession" WHERE "userId" IN (${list}); DELETE FROM "User" WHERE id IN (${list});`,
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
