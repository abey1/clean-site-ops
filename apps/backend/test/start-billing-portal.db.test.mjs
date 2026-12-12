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
const savedKeys = [
  "DATABASE_URL",
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS",
  "APP_ENV",
  "APP_PUBLIC_ORIGIN",
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_BASIC",
  "STRIPE_PRICE_BUSINESS",
  "STRIPE_PRICE_PROFESSIONAL",
  "STRIPE_PORTAL_CONFIGURATION_ID",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const { startBillingPortal } = await import("../dist/start-billing-portal.js");
const { startSubscriptionCheckout } = await import("../dist/start-subscription-checkout.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const portalUrl = "https://billing.stripe.com/p/session/test_sub009";

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "sub009-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("billing portal", { concurrency: 1, timeout: 60000 }, () => {
  it("opens the stored customer for the owner and leaves the subscription unchanged", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email, "BUSINESS"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);
    const calls = [];
    const portal = (input) => {
      calls.push(input);
      return Promise.resolve(portalUrl);
    };

    const missing = await startBillingPortal(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      portal,
    );
    assert.deepEqual(missing, { error: "subscription" });
    assert.equal(calls.length, 0);

    await storeCustomer(before.businessId, before.id, {
      stripeCustomerId: "cus_sub009_owner",
    });
    const started = await startBillingPortal(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      portal,
    );
    assert.deepEqual(started, { outcome: "started", url: portalUrl });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].customerId, "cus_sub009_owner");
    assert.equal(calls[0].returnUrl, "http://localhost:5173/billing/return");
    assert.equal(calls[0].idempotencyKey.startsWith("portal-"), true);
    let stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, "cus_sub009_owner");
    assert.equal(stored.stripeSubscriptionId, null);
    assert.equal(stored.currentPeriodEnd, null);
    assert.equal(subscriptionCount(email), 1);
    assert.equal(await userCount(email), 1);

    await storeCustomer(before.businessId, before.id, {
      status: "past_due",
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
    });
    const pastDue = await startBillingPortal(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      portal,
    );
    assert.deepEqual(pastDue, { outcome: "started", url: portalUrl });
    assert.equal(calls.length, 2);
    assert.notEqual(calls[1].idempotencyKey, calls[0].idempotencyKey);
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "past_due");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeCustomerId, "cus_sub009_owner");
    assert.equal(subscriptionCount(email), 1);

    const employee = await createUser("cleaner");
    const employeeRole = await addRole(employee.id, stored.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const forbidden = await startBillingPortal(
      { sessionId: employeeSession, membershipId: employeeRole },
      portal,
    );
    assert.deepEqual(forbidden, { error: "forbidden" });
    assert.equal(calls.length, 2);

    const otherEmail = uniqueEmail("other");
    await registerOwner(sample(otherEmail, "BASIC"));
    const other = await signIn({ email: otherEmail, password });
    assert.equal(other.outcome, "signed-in");
    const crossed = await startBillingPortal(
      { sessionId: other.sessionId, membershipId: opened.membershipId },
      portal,
    );
    assert.deepEqual(crossed, { error: "session" });
    assert.equal(calls.length, 2);
    const otherMissing = await startBillingPortal(
      { sessionId: other.sessionId, membershipId: other.membershipId },
      portal,
    );
    assert.deepEqual(otherMissing, { error: "subscription" });
    const otherRow = await subscriptionFor(otherEmail);
    await storeCustomer(otherRow.businessId, otherRow.id, {
      stripeCustomerId: "cus_sub009_other",
    });
    const otherPortal = await startBillingPortal(
      { sessionId: other.sessionId, membershipId: other.membershipId },
      portal,
    );
    assert.deepEqual(otherPortal, { outcome: "started", url: portalUrl });
    assert.equal(calls[2].customerId, "cus_sub009_other");
    stored = await subscriptionFor(email);
    assert.equal(stored.stripeCustomerId, "cus_sub009_owner");

    await assert.rejects(
      () =>
        startBillingPortal(
          { sessionId: opened.sessionId, membershipId: opened.membershipId },
          async () => "https://example.test/portal",
        ),
      /billing portal URL/,
    );
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "past_due");
    assert.equal(stored.stripeCustomerId, "cus_sub009_owner");
    assert.equal(stored.currentPeriodEnd, "1800000000");
  });

  it("refuses a portal request that is not from the owner", async () => {
    const email = uniqueEmail("route");
    await registerOwner(sample(email, "BASIC"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/subscription/portal",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });

    const waiting = await app.inject({
      method: "POST",
      url: "/subscription/portal",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId },
    });
    assert.equal(waiting.statusCode, 409);
    assert.deepEqual(waiting.json(), { error: "subscription" });
    assert.equal(waiting.body.includes("cus_"), false);

    const stored = await subscriptionFor(email);
    const employee = await createUser("route-cleaner");
    const employeeRole = await addRole(employee.id, stored.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const rejected = await app.inject({
      method: "POST",
      url: "/subscription/portal",
      headers: { "content-type": "application/json" },
      payload: { sessionId: employeeSession, membershipId: employeeRole },
    });
    await app.close();
    assert.equal(rejected.statusCode, 403);
    assert.deepEqual(rejected.json(), { error: "forbidden" });
    const after = await subscriptionFor(email);
    assert.equal(after.status, "incomplete");
    assert.equal(after.stripeCustomerId, null);
    assert.equal(subscriptionCount(email), 1);
  });

  it("opens a sandbox billing portal for the checkout customer", async () => {
    useSandbox();
    const email = uniqueEmail("live");
    await registerOwner(sample(email, "PROFESSIONAL"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    let checkout;
    try {
      checkout = await startSubscriptionCheckout({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
      });
    } catch (error) {
      throw new Error(safeStripeMessage(error));
    }
    assert.equal(checkout.outcome, "started");
    const before = await subscriptionFor(email);
    assert.equal(before.status, "incomplete");
    assert.equal(before.stripeCustomerId?.startsWith("cus_"), true);
    let started;
    try {
      started = await startBillingPortal({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
      });
    } catch (error) {
      throw new Error(safeStripeMessage(error));
    }
    assert.equal(started.outcome, "started");
    if (started.outcome === "started") {
      assert.equal(started.url.startsWith("https://billing.stripe.com/"), true);
      assert.equal(started.url.includes("sk_"), false);
    }
    const stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "PROFESSIONAL");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, before.stripeCustomerId);
    assert.equal(stored.stripeSubscriptionId, null);
    assert.equal(stored.currentPeriodEnd, null);
    assert.equal(subscriptionCount(email), 1);
    assert.equal(await userCount(email), 1);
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
  return `sub009-${label}-${randomUUID()}@example.test`;
}

function useSandbox() {
  const key = fileValues.STRIPE_SECRET_KEY || "";
  if (!key.startsWith("sk_test_")) {
    throw new Error("Stripe billing portal is not configured.");
  }
  process.env.APP_ENV = "development";
  process.env.STRIPE_SECRET_KEY = key;
  process.env.STRIPE_PRICE_BASIC = fileValues.STRIPE_PRICE_BASIC || "";
  process.env.STRIPE_PRICE_BUSINESS = fileValues.STRIPE_PRICE_BUSINESS || "";
  process.env.STRIPE_PRICE_PROFESSIONAL = fileValues.STRIPE_PRICE_PROFESSIONAL || "";
  process.env.STRIPE_PORTAL_CONFIGURATION_ID = fileValues.STRIPE_PORTAL_CONFIGURATION_ID || "";
  delete process.env.APP_PUBLIC_ORIGIN;
}

function safeStripeMessage(error) {
  const message = error instanceof Error ? error.message : "Stripe billing portal could not be opened.";
  if (message.includes("sk_") || message.includes("rk_") || message.includes("whsec_")) {
    return "Stripe billing portal could not be opened.";
  }
  return message;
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

async function storeCustomer(businessId, subscriptionId, data) {
  await withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.subscription.update({ where: { id: subscriptionId }, data }),
  );
}

async function userCount(email) {
  return prisma.user.count({
    where: { email: { equals: email, mode: "insensitive" } },
  });
}

function subscriptionFor(email) {
  const output = adminValue(
    `SELECT s.id || '|' || s.plan || '|' || s.status || '|' || coalesce(s."stripeCustomerId", '') || '|' || coalesce(s."stripeSubscriptionId", '') || '|' || coalesce(floor(extract(epoch FROM s."currentPeriodEnd"))::bigint::text, '') || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`,
  );
  const [id, plan, status, stripeCustomerId, stripeSubscriptionId, currentPeriodEnd, businessId] =
    output.split("|");
  return {
    id,
    plan,
    status,
    stripeCustomerId: stripeCustomerId === "" ? null : stripeCustomerId,
    stripeSubscriptionId: stripeSubscriptionId === "" ? null : stripeSubscriptionId,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub009-%@example.test';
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub009-%@example.test') THEN
    RAISE EXCEPTION 'sub009 users remain';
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
