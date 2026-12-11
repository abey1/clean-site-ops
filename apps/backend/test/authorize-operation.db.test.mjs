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
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "ACCESS_TOKEN_SIGNING_KEY"].map(
    (key) => [key, process.env[key]],
  ),
);
useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
process.env.ACCESS_TOKEN_SIGNING_KEY = "operation-test-signing-key";

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { issueAccessToken } = await import("../dist/access-token.js");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const signingKey = "operation-test-signing-key";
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

describe("operational access", { timeout: 30000 }, () => {
  it("rejects a revoked, expired, deactivated, or unsubscribed request", async () => {
    const user = await createUser("ACTIVE");
    const north = await createBusiness("active");
    const south = await createBusiness("active");
    const northRole = await addRole(user.id, north, "CLEANER");
    const southRole = await addRole(user.id, south, "CLEANER");
    const opened = await signIn({ email: user.email, password, membershipId: northRole });
    assert.equal(opened.outcome, "signed-in");
    const token = issueAccessToken(opened.sessionId, signingKey).token;
    const app = buildApp(async () => {});

    const allowed = await open(app, token, northRole);
    assert.equal(allowed.statusCode, 200);
    assert.deepEqual(allowed.json(), {
      outcome: "allowed",
      businessId: north,
      role: "CLEANER",
    });

    await setSubscription(south, "past_due");
    const unpaid = await open(app, token, southRole);
    assert.equal(unpaid.statusCode, 403);
    assert.deepEqual(unpaid.json(), { error: "subscription" });
    const stillNorth = await open(app, token, northRole);
    assert.equal(stillNorth.statusCode, 200);

    await deactivate(north, northRole);
    const deactivated = await open(app, token, northRole);
    assert.equal(deactivated.statusCode, 401);
    assert.deepEqual(deactivated.json(), { error: "session" });
    await setSubscription(south, "active");
    const otherBusiness = await open(app, token, southRole);
    assert.equal(otherBusiness.statusCode, 200);
    const southRow = await roleRow(south, southRole);
    assert.equal(southRow.deactivatedAt, null);

    await deactivate(south, southRole);
    const noneLeft = await open(app, token, southRole);
    assert.equal(noneLeft.statusCode, 401);
    const verified = (await import("../dist/access-token.js")).verifyAccessToken(token, signingKey);
    assert.equal(verified?.sessionId, opened.sessionId);

    await reactivate(south, southRole);
    await getPrismaClient("app_api").authSession.update({
      where: { id: opened.sessionId },
      data: { revokedAt: new Date() },
    });
    const revoked = await open(app, token, southRole);
    assert.equal(revoked.statusCode, 401);

    await getPrismaClient("app_api").authSession.update({
      where: { id: opened.sessionId },
      data: { revokedAt: null, expiresAt: new Date("2020-01-01T00:00:00.000Z") },
    });
    const expiredSession = await open(app, token, southRole);
    assert.equal(expiredSession.statusCode, 401);

    await getPrismaClient("app_api").authSession.update({
      where: { id: opened.sessionId },
      data: { expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    const expiredToken = issueAccessToken(
      opened.sessionId,
      signingKey,
      new Date(Date.now() - 16 * 60 * 1000),
    ).token;
    const expiredAccess = await open(app, expiredToken, southRole);
    assert.equal(expiredAccess.statusCode, 401);

    await getPrismaClient("app_api").user.update({
      where: { id: user.id },
      data: { accountStatus: "SUSPENDED" },
    });
    const suspended = await open(app, token, southRole);
    assert.equal(suspended.statusCode, 401);

    const missing = await app.inject({
      method: "POST",
      url: "/operations/access",
      headers: { "content-type": "application/json" },
      payload: { membershipId: southRole },
    });
    assert.equal(missing.statusCode, 401);
    await app.close();
  });
});

function open(app, token, membershipId) {
  return app.inject({
    method: "POST",
    url: "/operations/access",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    payload: { membershipId },
  });
}

async function createUser(accountStatus) {
  const id = randomUUID();
  const email = `auth012-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Access test",
      email,
      passwordHash: hashPassword(password),
      accountStatus,
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function createBusiness(subscriptionStatus) {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Access office",
        businessEmail: `auth012-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
    await tx.subscription.create({
      data: { businessId: id, plan: "BASIC", status: subscriptionStatus },
    });
  });
  createdBusinesses.push(id);
  return id;
}

async function addRole(userId, businessId, role) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId, businessId, role },
      select: { id: true },
    });
    return created.id;
  });
}

async function setSubscription(businessId, status) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.subscription.update({ where: { businessId }, data: { status } });
  });
}

async function deactivate(businessId, roleId) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.userRole.update({
      where: { id: roleId },
      data: { deactivatedAt: new Date() },
    });
  });
}

async function reactivate(businessId, roleId) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.userRole.update({
      where: { id: roleId },
      data: { deactivatedAt: null },
    });
  });
}

async function roleRow(businessId, roleId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const row = await tx.userRole.findUnique({ where: { id: roleId } });
    if (row === null) {
      throw new Error("Expected the membership row to remain.");
    }
    return row;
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
