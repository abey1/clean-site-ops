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
process.env.ACCESS_TOKEN_SIGNING_KEY = "staff-action-test-signing-key";

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { issueAccessToken } = await import("../dist/access-token.js");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const signingKey = "staff-action-test-signing-key";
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

describe("staff authorisation", { timeout: 30000 }, () => {
  it("refuses a database write the staff role cannot perform", async () => {
    const owner = await createUser();
    const cleaner = await createUser();
    const basicOwner = await createUser();
    const north = await createBusiness("PROFESSIONAL", "active");
    const south = await createBusiness("BASIC", "active");
    const east = await createBusiness("PROFESSIONAL", "active");
    const ownerRole = await addRole(owner.id, north, "BUSINESS_OWNER");
    const cleanerRole = await addRole(cleaner.id, north, "CLEANER");
    const eastRole = await addRole(cleaner.id, east, "CLEANER");
    const basicRole = await addRole(basicOwner.id, south, "BUSINESS_OWNER");

    const ownerSession = await signIn({ email: owner.email, password, membershipId: ownerRole });
    const cleanerSession = await signIn({
      email: cleaner.email,
      password,
      membershipId: cleanerRole,
    });
    const basicSession = await signIn({
      email: basicOwner.email,
      password,
      membershipId: basicRole,
    });
    assert.equal(ownerSession.outcome, "signed-in");
    assert.equal(cleanerSession.outcome, "signed-in");
    assert.equal(basicSession.outcome, "signed-in");
    const ownerToken = issueAccessToken(ownerSession.sessionId, signingKey).token;
    const cleanerToken = issueAccessToken(cleanerSession.sessionId, signingKey).token;
    const basicToken = issueAccessToken(basicSession.sessionId, signingKey).token;
    const app = buildApp(async () => {});
    const before = await roleCount(north);

    const refused = await act(app, cleanerToken, cleanerRole, "invite-owner");
    assert.equal(refused.statusCode, 403);
    assert.deepEqual(refused.json(), { error: "forbidden" });
    assert.equal(await roleCount(north), before);

    const written = await withBusinessContext(verifiedBusinessId(north), async (tx) => {
      return tx.userRole.create({
        data: { userId: cleaner.id, businessId: north, role: "SUPERVISOR" },
        select: { id: true },
      });
    });
    assert.match(written.id, /^[0-9a-f-]{36}$/i);
    await withBusinessContext(verifiedBusinessId(north), async (tx) => {
      await tx.userRole.delete({ where: { id: written.id } });
    });
    assert.equal(await roleCount(north), before);

    const allowed = await act(app, ownerToken, ownerRole, "invite-owner");
    assert.equal(allowed.statusCode, 200);
    assert.deepEqual(allowed.json(), {
      outcome: "allowed",
      businessId: north,
      role: "BUSINESS_OWNER",
      action: "invite-owner",
    });
    assert.equal(await roleCount(north), before);

    const basicCentre = await act(app, basicToken, basicRole, "notification-centre");
    assert.equal(basicCentre.statusCode, 403);
    assert.deepEqual(basicCentre.json(), { error: "entitlement" });
    const professionalCentre = await act(app, ownerToken, ownerRole, "notification-centre");
    assert.equal(professionalCentre.statusCode, 200);
    const cleanerCentre = await act(app, cleanerToken, cleanerRole, "notification-centre");
    assert.equal(cleanerCentre.statusCode, 200);
    const cleanerInvite = await act(app, cleanerToken, cleanerRole, "invite-owner");
    assert.equal(cleanerInvite.statusCode, 403);
    const professionalPush = await act(app, ownerToken, ownerRole, "push");
    assert.equal(professionalPush.statusCode, 200);
    const basicPush = await act(app, basicToken, basicRole, "push");
    assert.equal(basicPush.statusCode, 403);
    assert.deepEqual(basicPush.json(), { error: "entitlement" });

    await deactivate(north, cleanerRole);
    const deactivated = await act(app, cleanerToken, cleanerRole, "notification-centre");
    assert.equal(deactivated.statusCode, 401);
    const eastOpen = await act(app, cleanerToken, eastRole, "notification-centre");
    assert.equal(eastOpen.statusCode, 200);
    const eastRow = await roleRow(east, eastRole);
    assert.equal(eastRow.deactivatedAt, null);

    await setBusinessStatus(north, "INACTIVE");
    const closed = await act(app, ownerToken, ownerRole, "invite-owner");
    assert.equal(closed.statusCode, 403);
    assert.deepEqual(closed.json(), { error: "business" });
    const southStill = await act(app, basicToken, basicRole, "invite-owner");
    assert.equal(southStill.statusCode, 200);

    await setBusinessStatus(north, "ACTIVE");
    await setSubscription(north, "past_due");
    const unpaid = await act(app, ownerToken, ownerRole, "notification-centre");
    assert.equal(unpaid.statusCode, 403);
    assert.deepEqual(unpaid.json(), { error: "subscription" });
    await app.close();
  });
});

function act(app, token, membershipId, action) {
  return app.inject({
    method: "POST",
    url: "/operations/access",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    payload: { membershipId, action },
  });
}

async function createUser() {
  const id = randomUUID();
  const email = `sec001-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Staff action test",
      email,
      passwordHash: hashPassword(password),
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function createBusiness(plan, subscriptionStatus) {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Staff office",
        businessEmail: `sec001-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
    await tx.subscription.create({
      data: { businessId: id, plan, status: subscriptionStatus },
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

async function roleCount(businessId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return tx.userRole.count({ where: { businessId } });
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

async function deactivate(businessId, roleId) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.userRole.update({
      where: { id: roleId },
      data: { deactivatedAt: new Date() },
    });
  });
}

async function setBusinessStatus(businessId, status) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.business.update({ where: { id: businessId }, data: { status } });
  });
}

async function setSubscription(businessId, status) {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.subscription.update({ where: { businessId }, data: { status } });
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
