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
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);
useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const passwordHash = hashPassword(password);
const createdUsers = [];
const createdBusinesses = [];

after(async () => {
  await cleanup();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("sign in", { timeout: 60000 }, () => {
  it("checks the password before membership and keeps one session", async () => {
    const alone = await createUser("ACTIVE");
    const suspended = await createUser("SUSPENDED");
    const single = await createUser("ACTIVE");
    const owner = await createUser("ACTIVE");
    const blocked = await createUser("ACTIVE");
    const chooser = await createUser("ACTIVE");
    const other = await createUser("ACTIVE");
    const closedBusinessUser = await createUser("ACTIVE");

    const openBusiness = await createBusiness("Open business", "ACTIVE", "active");
    const pastDueBusiness = await createBusiness("Past due business", "ACTIVE", "past_due");
    const firstChoice = await createBusiness("North office", "ACTIVE", "active");
    const secondChoice = await createBusiness("South office", "ACTIVE", "active");
    const hiddenBusiness = await createBusiness("Hidden business", "ACTIVE", "active");
    const closedBusiness = await createBusiness("Closed office", "INACTIVE", "active");

    await addRole(single.id, openBusiness, "CLEANER");
    await addRole(owner.id, pastDueBusiness, "BUSINESS_OWNER");
    await addRole(blocked.id, pastDueBusiness, "CLEANER");
    await addRole(chooser.id, firstChoice, "SUPERVISOR");
    await addRole(chooser.id, secondChoice, "RECEPTIONIST");
    await addRole(other.id, hiddenBusiness, "CLEANER");
    await addRole(closedBusinessUser.id, closedBusiness, "CLEANER");

    const wrong = await signIn({ email: alone.email, password: "nope" });
    assert.deepEqual(wrong, { error: "credentials" });
    assert.equal(await sessionCount(alone.id), 0);

    const closed = await signIn({ email: suspended.email, password });
    assert.deepEqual(closed, { error: "account" });

    const empty = await signIn({ email: alone.email, password });
    assert.deepEqual(empty, { outcome: "no-membership" });
    assert.equal(await sessionCount(alone.id), 0);

    const entered = await signIn({ email: single.email, password });
    assert.equal(entered.outcome, "signed-in");
    assert.equal(entered.role, "Cleaner");
    assert.equal(entered.access, "operations");
    assert.equal(entered.businessName, "Open business");
    const again = await signIn({ email: single.email, password });
    assert.equal(again.sessionId, entered.sessionId);
    assert.equal(await sessionCount(single.id), 1);

    const limited = await signIn({ email: owner.email, password });
    assert.equal(limited.outcome, "signed-in");
    assert.equal(limited.role, "Owner");
    assert.equal(limited.access, "owner-limited");

    const employee = await signIn({ email: blocked.email, password });
    assert.equal(employee.outcome, "choose");
    assert.equal(employee.memberships.length, 1);
    assert.equal(employee.memberships[0].selectable, false);
    assert.equal(employee.memberships[0].notice, "subscription-inactive");
    assert.equal(await sessionCount(blocked.id), 0);
    const refused = await signIn({
      email: blocked.email,
      password,
      membershipId: employee.memberships[0].id,
    });
    assert.deepEqual(refused, { error: "selection" });

    const choices = await signIn({ email: chooser.email, password });
    assert.equal(choices.outcome, "choose");
    assert.deepEqual(
      choices.memberships.map((membership) => membership.businessName).sort(),
      ["North office", "South office"],
    );
    assert.equal(await sessionCount(chooser.id), 0);
    const selected = choices.memberships.find(
      (membership) => membership.businessName === "South office",
    );
    const chosen = await signIn({
      email: chooser.email,
      password,
      membershipId: selected.id,
    });
    assert.equal(chosen.outcome, "signed-in");
    assert.equal(chosen.businessName, "South office");
    assert.equal(chosen.role, "Receptionist");

    const closedOffice = await signIn({ email: closedBusinessUser.email, password });
    assert.equal(closedOffice.outcome, "choose");
    assert.equal(closedOffice.memberships[0].selectable, false);
    assert.equal(closedOffice.memberships[0].notice, "business-inactive");

    const isolated = await signIn({ email: single.email, password });
    assert.equal(isolated.businessName, "Open business");
    const app = buildApp(async () => {});
    const response = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: {
        origin: "http://127.0.0.1:5173",
        "content-type": "application/json",
      },
      payload: { email: other.email, password: "nope" },
    });
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), { error: "credentials" });
    assert.equal(response.headers["access-control-allow-origin"], "http://127.0.0.1:5173");
    await app.close();
  });
});

async function createUser(accountStatus) {
  const id = randomUUID();
  const email = `auth004-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: { id, name: "Sign in test", email, passwordHash, accountStatus },
  });
  createdUsers.push(id);
  return { id, email };
}

async function createBusiness(legalName, status, subscriptionStatus) {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName,
        businessEmail: `auth004-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status,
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
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.userRole.create({ data: { userId, businessId, role } });
  });
}

async function sessionCount(userId) {
  return getPrismaClient("app_api").authSession.count({ where: { userId } });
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
      adminCleanup(businessId);
    }
  }
  if (createdUsers.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  }
}

function adminCleanup(businessId) {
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
