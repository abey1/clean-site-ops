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
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "PASSWORD_RESET_LIFETIME_SECONDS"].map(
    (key) => [key, process.env[key]],
  ),
);
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.PASSWORD_RESET_LIFETIME_SECONDS = "3600";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient } = await import("@cleaning-platform/database");
const { hashAccountToken, issueAccountToken } = await import("../dist/account-token.js");
const { buildApp } = await import("../dist/app.js");
const {
  resetPasswordResetDelivery,
  setPasswordResetDelivery,
} = await import("../dist/password-reset-mail.js");
const {
  PASSWORD_RESET_ADDRESS_LIMIT,
  PASSWORD_RESET_EMAIL_LIMIT,
  resetPasswordResetRateLimit,
} = await import("../dist/password-reset-rate-limit.js");

const createdUsers = [];
const sent = [];

after(async () => {
  resetPasswordResetDelivery();
  resetPasswordResetRateLimit();
  deleteFixtures();
  const remaining = await getPrismaClient("app_api").user.count({
    where: { email: { startsWith: "auth007-" } },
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

describe("password reset request", { timeout: 30000 }, () => {
  it("sends one hashed reset link and the same response for an unknown email", async () => {
    resetPasswordResetRateLimit();
    sent.length = 0;
    setPasswordResetDelivery((message) => {
      sent.push(message);
    });
    const user = await createUser();
    const verification = await issueAccountToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      lifetimeSeconds: 86400,
    });
    const app = buildApp(async () => {});
    const started = Date.now();

    const known = await ask(app, user.email.toUpperCase(), "10.2.0.1");
    const unknown = await ask(app, `auth007-missing-${user.id}@example.test`, "10.2.0.2");
    assert.equal(known.statusCode, 200);
    assert.deepEqual(known.json(), { outcome: "accepted" });
    assert.deepEqual(unknown.json(), known.json());
    assert.equal(unknown.statusCode, 200);

    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, user.email);
    const link = new URL(sent[0].link);
    const token = link.searchParams.get("token");
    assert.equal(link.origin, "http://127.0.0.1:5173");
    assert.equal(link.pathname, "/reset-password");
    assert.equal(typeof token, "string");
    assert.equal(known.body.includes(token), false);
    assert.equal(unknown.body.includes(token), false);

    const rows = await getPrismaClient("app_api").accountToken.findMany({
      where: { userId: user.id },
    });
    const resetRows = rows.filter((row) => row.purpose === "PASSWORD_RESET");
    const verificationRows = rows.filter((row) => row.purpose === "EMAIL_VERIFICATION");
    assert.equal(resetRows.length, 1);
    assert.equal(resetRows[0].tokenHash, hashAccountToken(token));
    assert.equal(resetRows[0].tokenHash.includes(token), false);
    assert.equal(resetRows[0].usedAt, null);
    assert.equal(resetRows[0].revokedAt, null);
    assert.equal(Math.abs(resetRows[0].expiresAt.getTime() - (started + 3600 * 1000)) < 5000, true);
    assert.equal(verificationRows.length, 1);
    assert.equal(verificationRows[0].tokenHash, hashAccountToken(verification.token));
    assert.equal(verificationRows[0].revokedAt, null);
    assert.equal(JSON.stringify(rows).includes(token), false);

    const replacement = await ask(app, user.email, "10.2.0.3");
    assert.equal(replacement.statusCode, 200);
    assert.equal(sent.length, 2);
    const replacementToken = new URL(sent[1].link).searchParams.get("token");
    const afterReplacement = await getPrismaClient("app_api").accountToken.findMany({
      where: { userId: user.id, purpose: "PASSWORD_RESET" },
      orderBy: { createdAt: "asc" },
    });
    assert.equal(afterReplacement.length, 2);
    assert.equal(afterReplacement[0].tokenHash, hashAccountToken(token));
    assert.notEqual(afterReplacement[0].revokedAt, null);
    assert.equal(afterReplacement[1].tokenHash, hashAccountToken(replacementToken));
    assert.equal(afterReplacement[1].revokedAt, null);
    const verificationStillLive = await getPrismaClient("app_api").accountToken.findFirst({
      where: { userId: user.id, purpose: "EMAIL_VERIFICATION", revokedAt: null, usedAt: null },
    });
    assert.equal(verificationStillLive?.tokenHash, hashAccountToken(verification.token));

    const missing = await app.inject({
      method: "POST",
      url: "/password-reset",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(missing.statusCode, 400);
    assert.deepEqual(missing.json(), { error: "email" });
    await app.close();
  });

  it("returns the same limit for a known and an unknown email", async () => {
    resetPasswordResetRateLimit();
    sent.length = 0;
    setPasswordResetDelivery((message) => {
      sent.push(message);
    });
    const user = await createUser();
    const app = buildApp(async () => {});

    for (let attempt = 0; attempt < PASSWORD_RESET_EMAIL_LIMIT; attempt += 1) {
      const accepted = await ask(app, user.email, `10.3.0.${attempt}`);
      assert.equal(accepted.statusCode, 200);
    }
    const limitedKnown = await ask(app, user.email, "10.3.0.50");
    const other = `auth007-other-${user.id}@example.test`;
    for (let attempt = 0; attempt < PASSWORD_RESET_EMAIL_LIMIT; attempt += 1) {
      const accepted = await ask(app, other, `10.4.0.${attempt}`);
      assert.equal(accepted.statusCode, 200);
      assert.deepEqual(accepted.json(), { outcome: "accepted" });
    }
    const limitedUnknown = await ask(app, other, "10.4.0.50");
    assert.equal(limitedKnown.statusCode, 429);
    assert.deepEqual(limitedKnown.json(), { error: "rate" });
    assert.deepEqual(limitedUnknown.json(), limitedKnown.json());
    assert.equal(sent.length, PASSWORD_RESET_EMAIL_LIMIT);
    const live = await getPrismaClient("app_api").accountToken.count({
      where: { userId: user.id, purpose: "PASSWORD_RESET", revokedAt: null, usedAt: null },
    });
    assert.equal(live, 1);

    resetPasswordResetRateLimit();
    for (let attempt = 0; attempt < PASSWORD_RESET_ADDRESS_LIMIT; attempt += 1) {
      const accepted = await ask(app, `auth007-ip-${user.id}-${attempt}@example.test`, "10.5.0.1");
      assert.equal(accepted.statusCode, 200);
    }
    const limitedAddress = await ask(app, user.email, "10.5.0.1");
    assert.equal(limitedAddress.statusCode, 429);
    assert.deepEqual(limitedAddress.json(), { error: "rate" });
    assert.equal(sent.length, PASSWORD_RESET_EMAIL_LIMIT);
    await app.close();
  });
});

function ask(app, email, remoteAddress) {
  return app.inject({
    method: "POST",
    url: "/password-reset",
    headers: { "content-type": "application/json" },
    remoteAddress,
    payload: { email },
  });
}

async function createUser() {
  const id = randomUUID();
  const email = `auth007-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Password reset test",
      email,
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id, email };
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
      `DELETE FROM "AccountToken" WHERE "userId" IN (${list}); DELETE FROM "User" WHERE id IN (${list});`,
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
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      continue;
    }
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
