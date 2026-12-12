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

const createdUsers = [];

after(async () => {
  deleteFixtures();
  const remaining = await getPrismaClient("app_api").user.count({
    where: { email: { startsWith: "auth010-" } },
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

describe("personal profile", { timeout: 20000 }, () => {
  it("updates only the signed-in user's name and phone", async () => {
    const user = await createUser("Ada Owner", null);
    const session = await openSession(user.id);
    const before = await userRow(user.id);
    const app = buildApp(async () => {});

    const loaded = await app.inject({
      method: "GET",
      url: `/profile?sessionId=${session.id}`,
    });
    assert.equal(loaded.statusCode, 200);
    assert.deepEqual(loaded.json(), { name: "Ada Owner", phone: null });

    const saved = await save(app, session.id, "  Ada Updated  ", " 0400 000 000 ");
    assert.equal(saved.statusCode, 200);
    assert.deepEqual(saved.json(), {
      outcome: "saved",
      name: "Ada Updated",
      phone: "0400 000 000",
    });
    const afterSave = await userRow(user.id);
    assert.equal(afterSave.name, "Ada Updated");
    assert.equal(afterSave.phone, "0400 000 000");
    assert.equal(afterSave.email, before.email);
    assert.equal(afterSave.passwordHash, before.passwordHash);
    assert.equal((await sessionRow(session.id)).revokedAt, null);

    const cleared = await save(app, session.id, "Ada Updated", "");
    assert.equal(cleared.statusCode, 200);
    assert.equal(cleared.json().phone, null);
    assert.equal((await userRow(user.id)).phone, null);

    const blank = await save(app, session.id, "   ", "0400000000");
    assert.equal(blank.statusCode, 400);
    assert.deepEqual(blank.json(), { error: "profile" });
    const longName = await save(app, session.id, "A".repeat(161), null);
    assert.equal(longName.statusCode, 400);
    const longPhone = await save(app, session.id, "Ada Updated", "1".repeat(31));
    assert.equal(longPhone.statusCode, 400);
    assert.equal((await userRow(user.id)).name, "Ada Updated");
    assert.equal((await userRow(user.id)).phone, null);
    await app.close();
  });

  it("rejects a closed session without changing the profile", async () => {
    const user = await createUser("Still Ada", "0400111222");
    const session = await openSession(user.id);
    const app = buildApp(async () => {});

    await getPrismaClient("app_api").authSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date("2020-01-01T00:00:00.000Z") },
    });
    const expired = await save(app, session.id, "Changed", "0499999999");
    assert.equal(expired.statusCode, 401);
    assert.deepEqual(expired.json(), { error: "session" });

    await getPrismaClient("app_api").authSession.update({
      where: { id: session.id },
      data: { expiresAt: session.expiresAt, revokedAt: new Date("2026-12-12T00:00:00.000Z") },
    });
    const revoked = await save(app, session.id, "Changed", "0499999999");
    assert.equal(revoked.statusCode, 401);

    await getPrismaClient("app_api").user.update({
      where: { id: user.id },
      data: { accountStatus: "SUSPENDED" },
    });
    await getPrismaClient("app_api").authSession.update({
      where: { id: session.id },
      data: { revokedAt: null },
    });
    const suspended = await save(app, session.id, "Changed", "0499999999");
    assert.equal(suspended.statusCode, 401);

    const missing = await app.inject({ method: "GET", url: "/profile" });
    assert.equal(missing.statusCode, 401);
    const row = await userRow(user.id);
    assert.equal(row.name, "Still Ada");
    assert.equal(row.phone, "0400111222");
    await app.close();
  });
});

function save(app, sessionId, name, phone) {
  return app.inject({
    method: "POST",
    url: "/profile",
    headers: { "content-type": "application/json" },
    payload: { sessionId, name, phone },
  });
}

async function createUser(name, phone) {
  const id = randomUUID();
  const email = `auth010-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name,
      email,
      phone,
      passwordHash: "scrypt$stored",
      accountStatus: "ACTIVE",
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

async function userRow(userId) {
  const user = await getPrismaClient("app_api").user.findUnique({ where: { id: userId } });
  if (user === null) {
    throw new Error("Expected the user row to remain.");
  }
  return user;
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
