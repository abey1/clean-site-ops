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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { readOwnerSubscription } = await import("../dist/confirm-subscription-plan.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const periodEnd = "2027-01-15T08:00:00.000Z";

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "sub006-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("subscription details", { concurrency: 1, timeout: 60000 }, () => {
  it("shows the owner their plan, status, and period end", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email, "BUSINESS"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);

    const incomplete = await readOwnerSubscription({
      sessionId: opened.sessionId,
      membershipId: opened.membershipId,
    });
    assert.deepEqual(incomplete, {
      plan: "BUSINESS",
      status: "incomplete",
      currentPeriodEnd: null,
    });
    assert.equal("stripeCustomerId" in incomplete, false);
    assert.equal("stripeSubscriptionId" in incomplete, false);

    await withBusinessContext(verifiedBusinessId(before.businessId), (tx) =>
      tx.subscription.update({
        where: { id: before.id },
        data: {
          status: "past_due",
          currentPeriodEnd: new Date(periodEnd),
          stripeCustomerId: "cus_sub006_owner",
        },
      }),
    );
    const loaded = await readOwnerSubscription({
      sessionId: opened.sessionId,
      membershipId: opened.membershipId,
    });
    assert.deepEqual(loaded, {
      plan: "BUSINESS",
      status: "past_due",
      currentPeriodEnd: periodEnd,
    });
    const stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "past_due");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeCustomerId, "cus_sub006_owner");
    assert.equal(subscriptionCount(email), 1);

    const app = buildApp(async () => {});
    const response = await app.inject({
      method: "GET",
      url: `/subscription?${new URLSearchParams({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
      }).toString()}`,
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), loaded);
    assert.equal(response.body.includes("cus_"), false);
    assert.equal(response.body.includes("sk_"), false);

    const employee = await createUser("cleaner");
    const employeeRole = await addRole(employee.id, before.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const forbidden = await readOwnerSubscription({
      sessionId: employeeSession,
      membershipId: employeeRole,
    });
    assert.deepEqual(forbidden, { error: "forbidden" });

    const otherEmail = uniqueEmail("other");
    await registerOwner(sample(otherEmail, "BASIC"));
    const other = await signIn({ email: otherEmail, password });
    assert.equal(other.outcome, "signed-in");
    const otherView = await readOwnerSubscription({
      sessionId: other.sessionId,
      membershipId: other.membershipId,
    });
    assert.deepEqual(otherView, { plan: "BASIC", status: "incomplete", currentPeriodEnd: null });
    const crossed = await app.inject({
      method: "GET",
      url: `/subscription?${new URLSearchParams({
        sessionId: other.sessionId,
        membershipId: opened.membershipId,
      }).toString()}`,
    });
    await app.close();
    assert.equal(crossed.statusCode, 401);
    assert.deepEqual(crossed.json(), { error: "session" });
    const again = await subscriptionFor(email);
    assert.equal(again.status, "past_due");
    assert.equal(again.currentPeriodEnd, "1800000000");
    assert.equal(again.stripeCustomerId, "cus_sub006_owner");
  });
});

function sample(email, plan) {
  return {
    plan,
    name: "Ada Owner",
    email,
    password,
    legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  };
}

function uniqueEmail(label) {
  return `sub006-${label}-${randomUUID()}@example.test`;
}

async function createUser(label) {
  const id = randomUUID();
  await prisma.user.create({
    data: {
      id,
      name: "Cleaner",
      email: uniqueEmail(label),
      passwordHash: "stored",
      accountStatus: "ACTIVE",
    },
  });
  return { id };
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

function subscriptionFor(email) {
  const output = adminValue(
    `SELECT s.id || '|' || s.plan || '|' || s.status || '|' || coalesce(s."stripeCustomerId", '') || '|' || coalesce(floor(extract(epoch FROM s."currentPeriodEnd"))::bigint::text, '') || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`,
  );
  const [id, plan, status, stripeCustomerId, currentPeriodEnd, businessId] = output.split("|");
  return {
    id,
    plan,
    status,
    stripeCustomerId: stripeCustomerId === "" ? null : stripeCustomerId,
    currentPeriodEnd: currentPeriodEnd === "" ? null : currentPeriodEnd,
    businessId,
  };
}

function subscriptionCount(email) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Subscription" s JOIN "UserRole" r ON r."businessId" = s."businessId" JOIN "User" u ON u.id = r."userId" WHERE lower(u.email) = lower('${email}') AND r.role = 'BUSINESS_OWNER'`,
    ),
  );
}

function adminValue(sql) {
  return execFileSync(
    "docker",
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql],
    { encoding: "utf8" },
  ).trim();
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
  businesses uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub006-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg("businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "BusinessOwnerProfile" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub006-%@example.test') THEN
    RAISE EXCEPTION 'sub006 users remain';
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
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
