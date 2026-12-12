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
const { confirmSubscriptionPlan, readOwnerSubscription } = await import("../dist/confirm-subscription-plan.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "sub002-", mode: "insensitive" } },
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

describe("subscription plan confirmation", { timeout: 60000 }, () => {
  it("updates the same incomplete subscription and refuses anyone else", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email, "BASIC"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const membershipId = opened.membershipId;
    const before = await subscriptionFor(email);
    const app = buildApp(async () => {});

    const confirmed = await confirm(app, opened.sessionId, membershipId, "PROFESSIONAL");
    assert.equal(confirmed.statusCode, 200);
    assert.deepEqual(confirmed.json(), { outcome: "confirmed", plan: "PROFESSIONAL" });
    assert.equal(confirmed.body.includes("price_"), false);
    let stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "PROFESSIONAL");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, null);
    assert.equal(stored.stripeSubscriptionId, null);
    assert.equal(subscriptionCount(email), 1);

    const retried = await confirmSubscriptionPlan({
      sessionId: opened.sessionId,
      membershipId,
      plan: "BUSINESS",
    });
    assert.deepEqual(retried, { outcome: "confirmed", plan: "BUSINESS" });
    stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "incomplete");
    assert.equal(subscriptionCount(email), 1);

    const loaded = await readOwnerSubscription({
      sessionId: opened.sessionId,
      membershipId,
    });
    assert.deepEqual(loaded, { plan: "BUSINESS", status: "incomplete", currentPeriodEnd: null });

    const rejected = await confirmSubscriptionPlan({
      sessionId: opened.sessionId,
      membershipId,
      plan: "ENTERPRISE",
    });
    assert.deepEqual(rejected, { error: "plan" });
    assert.equal((await subscriptionFor(email)).plan, "BUSINESS");

    const employee = await createUser();
    const employeeRole = await addRole(employee.id, stored.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const forbidden = await confirmSubscriptionPlan({
      sessionId: employeeSession,
      membershipId: employeeRole,
      plan: "BASIC",
    });
    assert.deepEqual(forbidden, { error: "forbidden" });
    assert.equal((await subscriptionFor(email)).plan, "BUSINESS");

    await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) =>
      tx.subscription.update({
        where: { id: stored.id },
        data: { status: "active" },
      }),
    );
    const active = await confirmSubscriptionPlan({
      sessionId: opened.sessionId,
      membershipId,
      plan: "BASIC",
    });
    assert.deepEqual(active, { error: "subscription" });
    const finalRow = await subscriptionFor(email);
    assert.equal(finalRow.id, before.id);
    assert.equal(finalRow.plan, "BUSINESS");
    assert.equal(finalRow.status, "active");
    await app.close();
  });
});

function confirm(app, sessionId, membershipId, plan) {
  return app.inject({
    method: "POST",
    url: "/subscription/plan",
    headers: { "content-type": "application/json" },
    payload: { sessionId, membershipId, plan },
  });
}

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
  return `sub002-${label}-${randomUUID()}@example.test`;
}

async function createUser() {
  const id = randomUUID();
  await prisma.user.create({
    data: {
      id,
      name: "Cleaner",
      email: uniqueEmail("cleaner"),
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
    `SELECT s.id || '|' || s.plan || '|' || s.status || '|' || coalesce(s."stripeCustomerId", '') || '|' || coalesce(s."stripeSubscriptionId", '') || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`,
  );
  const [id, plan, status, stripeCustomerId, stripeSubscriptionId, businessId] = output.split("|");
  return {
    id,
    plan,
    status,
    stripeCustomerId: stripeCustomerId === "" ? null : stripeCustomerId,
    stripeSubscriptionId: stripeSubscriptionId === "" ? null : stripeSubscriptionId,
    businessId,
  };
}

function subscriptionCount(email) {
  return Number(adminValue(
    `SELECT count(*) FROM "Subscription" s JOIN "UserRole" r ON r."businessId" = s."businessId" JOIN "User" u ON u.id = r."userId" WHERE lower(u.email) = lower('${email}') AND r.role = 'BUSINESS_OWNER'`,
  ));
}

function adminValue(sql) {
  return execFileSync(
    "docker",
    [
      "exec",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-tA",
      "-c",
      sql,
    ],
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub002-%@example.test';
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub002-%@example.test') THEN
    RAISE EXCEPTION 'sub002 users remain';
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
