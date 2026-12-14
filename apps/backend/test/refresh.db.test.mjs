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
  [
    "DATABASE_URL",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD",
    "ACCESS_TOKEN_SIGNING_KEY",
    "APP_ENV",
  ].map((key) => [key, process.env[key]]),
);
useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
process.env.ACCESS_TOKEN_SIGNING_KEY = "refresh-test-signing-key";
process.env.APP_ENV = "development";

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { verifyAccessToken } = await import("../dist/access-token.js");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const createdUsers = [];
const createdBusinesses = [];

after(async () => {
  await cleanup();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("session refresh", { timeout: 30000 }, () => {
  it("extends a live active session and rejects a dead one", async () => {
    const user = await createUser("ACTIVE");
    const other = await createUser("ACTIVE");
    const businessId = await createBusiness();
    const otherBusinessId = await createBusiness();
    await addRole(user.id, businessId);
    await addRole(other.id, otherBusinessId);

    const app = buildApp(async () => {});
    const signedIn = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email: user.email, password },
    });
    assert.equal(signedIn.statusCode, 200);
    const sessionId = signedIn.json().sessionId;
    const cookie = cookieValue(signedIn.headers["set-cookie"]);
    assert.match(cookie, new RegExp(`refresh=${sessionId}`));
    assert.match(cookie, /HttpOnly/);
    assert.equal(cookie.includes("Secure"), false);

    const before = await sessionRow(sessionId);
    const refreshed = await app.inject({
      method: "POST",
      url: "/session/refresh",
      headers: { cookie: `refresh=${sessionId}`, origin: "http://127.0.0.1:5173" },
    });
    assert.equal(refreshed.statusCode, 200);
    assert.equal(refreshed.headers["access-control-allow-credentials"], "true");
    const body = refreshed.json();
    assert.equal(body.sessionId, sessionId);
    const access = verifyAccessToken(body.accessToken, "refresh-test-signing-key");
    assert.equal(access?.sessionId, sessionId);
    assert.equal(body.expiresAt, access.expiresAt.toISOString());
    assert.ok(access.expiresAt.getTime() - Date.now() < 16 * 60 * 1000);
    const after = await sessionRow(sessionId);
    assert.equal(after.id, sessionId);
    assert.ok(after.expiresAt.getTime() > before.expiresAt.getTime());
    assert.equal(after.revokedAt, null);

    const otherSession = await signIn({ email: other.email, password });
    const otherBefore = await sessionRow(otherSession.sessionId);
    await app.inject({
      method: "POST",
      url: "/session/refresh",
      headers: { cookie: `refresh=${sessionId}` },
    });
    const otherAfter = await sessionRow(otherSession.sessionId);
    assert.equal(otherAfter.expiresAt.toISOString(), otherBefore.expiresAt.toISOString());
    const extended = await sessionRow(sessionId);

    const loggedOut = await app.inject({
      method: "POST",
      url: "/log-out",
      headers: { "content-type": "application/json", cookie: `refresh=${sessionId}` },
      payload: { sessionId },
    });
    assert.match(String(loggedOut.headers["set-cookie"]), /Max-Age=0/);
    const revoked = await app.inject({
      method: "POST",
      url: "/session/refresh",
      headers: { cookie: `refresh=${sessionId}` },
    });
    assert.equal(revoked.statusCode, 401);
    assert.deepEqual(revoked.json(), { error: "session" });
    const revokedRow = await sessionRow(sessionId);
    assert.ok(revokedRow.revokedAt instanceof Date);
    assert.equal(revokedRow.expiresAt.toISOString(), extended.expiresAt.toISOString());

    const expiredUser = await createUser("ACTIVE");
    const expiredBusiness = await createBusiness();
    await addRole(expiredUser.id, expiredBusiness);
    const expiredSignIn = await signIn({ email: expiredUser.email, password });
    const expiredAt = new Date("2020-01-01T00:00:00.000Z");
    await getPrismaClient("app_api").authSession.update({
      where: { id: expiredSignIn.sessionId },
      data: { expiresAt: expiredAt },
    });
    const expired = await app.inject({
      method: "POST",
      url: "/session/refresh",
      headers: { cookie: `refresh=${expiredSignIn.sessionId}` },
    });
    assert.equal(expired.statusCode, 401);
    assert.equal(
      (await sessionRow(expiredSignIn.sessionId)).expiresAt.toISOString(),
      expiredAt.toISOString(),
    );

    await getPrismaClient("app_api").user.update({
      where: { id: other.id },
      data: { accountStatus: "SUSPENDED" },
    });
    const suspended = await app.inject({
      method: "POST",
      url: "/session/refresh",
      headers: { cookie: `refresh=${otherSession.sessionId}` },
    });
    assert.equal(suspended.statusCode, 401);
    assert.equal(
      (await sessionRow(otherSession.sessionId)).expiresAt.toISOString(),
      otherBefore.expiresAt.toISOString(),
    );

    const missing = await app.inject({ method: "POST", url: "/session/refresh" });
    assert.equal(missing.statusCode, 401);
    await app.close();
  });
});

function cookieValue(header) {
  return Array.isArray(header) ? header.join(";") : String(header);
}

async function sessionRow(id) {
  const row = await getPrismaClient("app_api").authSession.findUnique({ where: { id } });
  if (row === null) {
    throw new Error("Expected the session row to remain.");
  }
  return row;
}

async function createUser(accountStatus) {
  const id = randomUUID();
  const email = `auth006-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Refresh test",
      email,
      passwordHash: hashPassword(password),
      accountStatus,
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function createBusiness() {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Refresh office",
        businessEmail: `auth006-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
    await tx.subscription.create({
      data: { businessId: id, plan: "BASIC", status: "active" },
    });
  });
  createdBusinesses.push(id);
  return id;
}

async function addRole(userId, businessId) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.userRole.create({
      data: { userId, businessId, role: "CLEANER" },
    });
  });
}

async function cleanup() {
  const prisma = getPrismaClient("app_api");
  for (const userId of createdUsers) {
    await prisma.authSession.deleteMany({ where: { userId } });
  }
  for (const businessId of createdBusinesses) {
    try {
      await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        await tx.userRole.deleteMany({ where: { businessId } });
        await tx.subscription.deleteMany({ where: { businessId } });
        await tx.business.delete({ where: { id: businessId } });
      });
    } catch {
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
          `DELETE FROM "UserRole" WHERE "businessId" = '${businessId}'; DELETE FROM "Subscription" WHERE "businessId" = '${businessId}'; DELETE FROM "Business" WHERE id = '${businessId}';`,
        ],
        { stdio: "pipe" },
      );
    }
  }
  if (createdUsers.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  }
}

function useRole(role, passwordValue) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = passwordValue;
  delete process.env.DATABASE_URL;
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
