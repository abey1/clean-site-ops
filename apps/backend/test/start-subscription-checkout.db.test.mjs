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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const { startSubscriptionCheckout } = await import("../dist/start-subscription-checkout.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const checkoutUrl = "https://checkout.stripe.com/c/pay/cs_test_sub003";

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "sub003-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("subscription checkout", { concurrency: 1, timeout: 60000 }, () => {
  it("reuses one customer and leaves the subscription incomplete", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email, "BUSINESS"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);
    const calls = { customers: 0, checkouts: 0 };
    const clients = {
      createCustomer: async (input) => {
        calls.customers += 1;
        assert.equal(input.businessId, before.businessId);
        assert.equal(input.ownerEmail, email);
        assert.equal(input.businessName, "Ada Cleaning Pty Ltd");
        assert.equal(input.idempotencyKey, `customer-${before.businessId}`);
        return "cus_sub003reuse";
      },
      createCheckout: async (input) => {
        calls.checkouts += 1;
        assert.equal(input.customerId, "cus_sub003reuse");
        assert.equal(input.plan, "BUSINESS");
        assert.equal(input.businessId, before.businessId);
        assert.equal(input.successUrl, "http://localhost:5173/checkout/success");
        assert.equal(input.cancelUrl, "http://localhost:5173/checkout/cancel");
        return { url: checkoutUrl };
      },
    };

    const started = await startSubscriptionCheckout(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      clients,
    );
    assert.deepEqual(started, { outcome: "started", url: checkoutUrl });
    let stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, "cus_sub003reuse");
    assert.equal(stored.stripeSubscriptionId, null);
    assert.equal(subscriptionCount(email), 1);
    assert.equal(await userCount(email), 1);

    const resumed = await startSubscriptionCheckout(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      clients,
    );
    assert.deepEqual(resumed, { outcome: "started", url: checkoutUrl });
    assert.equal(calls.customers, 1);
    assert.equal(calls.checkouts, 2);
    stored = await subscriptionFor(email);
    assert.equal(stored.stripeCustomerId, "cus_sub003reuse");
    assert.equal(stored.status, "incomplete");

    const employee = await createUser();
    const employeeRole = await addRole(employee.id, stored.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const forbidden = await startSubscriptionCheckout(
      { sessionId: employeeSession, membershipId: employeeRole },
      clients,
    );
    assert.deepEqual(forbidden, { error: "forbidden" });
    assert.equal(calls.customers, 1);

    await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) =>
      tx.subscription.update({
        where: { id: stored.id },
        data: { status: "active" },
      }),
    );
    const active = await startSubscriptionCheckout(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      {
        createCustomer: async () => {
          throw new Error("customer was created");
        },
        createCheckout: async () => {
          throw new Error("checkout was created");
        },
      },
    );
    assert.deepEqual(active, { error: "subscription" });
    const finalRow = await subscriptionFor(email);
    assert.equal(finalRow.status, "active");
    assert.equal(finalRow.stripeCustomerId, "cus_sub003reuse");
    assert.equal(finalRow.stripeSubscriptionId, null);
  });

  it("keeps the account when checkout is abandoned after the customer exists", async () => {
    const email = uniqueEmail("abandon");
    const created = await registerOwner(sample(email, "BASIC"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    await assert.rejects(
      () =>
        startSubscriptionCheckout(
          { sessionId: opened.sessionId, membershipId: opened.membershipId },
          {
            createCustomer: async () => "cus_sub003keep",
            createCheckout: async () => {
              throw new Error("checkout down");
            },
          },
        ),
      /checkout down/,
    );
    const stored = await subscriptionFor(email);
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, "cus_sub003keep");
    assert.equal(stored.stripeSubscriptionId, null);
    assert.equal(subscriptionCount(email), 1);
    assert.equal(await userCount(email), 1);
  });

  it("starts hosted checkout without activating the subscription", async () => {
    useSandbox();
    const email = uniqueEmail("live");
    await registerOwner(sample(email, "PROFESSIONAL"));
    const opened = await signIn({ email, password });
    let started;
    try {
      started = await startSubscriptionCheckout({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Stripe checkout could not be started.";
      if (message.includes("sk_") || message.includes("rk_")) {
        throw new Error("Stripe checkout could not be started.");
      }
      throw new Error(message);
    }
    assert.equal(started.outcome, "started");
    const app = buildApp(async () => {});
    const response = await app.inject({
      method: "POST",
      url: "/subscription/checkout",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId },
    });
    const body = response.body;
    assert.equal(body.includes("sk_"), false);
    if (response.statusCode !== 200) {
      throw new Error("Stripe checkout could not be started.");
    }
    const json = response.json();
    assert.equal(json.outcome, "started");
    assert.equal(typeof json.url, "string");
    assert.equal(json.url.startsWith("https://checkout.stripe.com/"), true);
    assert.equal("customerId" in json, false);
    const stored = await subscriptionFor(email);
    assert.equal(stored.plan, "PROFESSIONAL");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId?.startsWith("cus_"), true);
    assert.equal(stored.stripeSubscriptionId, null);
    const again = await app.inject({
      method: "POST",
      url: "/subscription/checkout",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId },
    });
    await app.close();
    assert.equal(again.statusCode, 200);
    const resumed = await subscriptionFor(email);
    assert.equal(resumed.id, stored.id);
    assert.equal(resumed.stripeCustomerId, stored.stripeCustomerId);
    assert.equal(resumed.status, "incomplete");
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
  return `sub003-${label}-${randomUUID()}@example.test`;
}

function useSandbox() {
  const key = fileValues.STRIPE_SECRET_KEY || "";
  if (!key.startsWith("sk_test_")) {
    throw new Error("Stripe checkout is not configured.");
  }
  process.env.APP_ENV = "development";
  process.env.STRIPE_SECRET_KEY = key;
  process.env.STRIPE_PRICE_BASIC = fileValues.STRIPE_PRICE_BASIC || "";
  process.env.STRIPE_PRICE_BUSINESS = fileValues.STRIPE_PRICE_BUSINESS || "";
  process.env.STRIPE_PRICE_PROFESSIONAL = fileValues.STRIPE_PRICE_PROFESSIONAL || "";
  process.env.STRIPE_PORTAL_CONFIGURATION_ID = fileValues.STRIPE_PORTAL_CONFIGURATION_ID || "";
  delete process.env.APP_PUBLIC_ORIGIN;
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

async function userCount(email) {
  return prisma.user.count({
    where: { email: { equals: email, mode: "insensitive" } },
  });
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub003-%@example.test';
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub003-%@example.test') THEN
    RAISE EXCEPTION 'sub003 users remain';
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
