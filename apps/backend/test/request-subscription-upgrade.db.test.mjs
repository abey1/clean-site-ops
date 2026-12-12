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
process.env.APP_ENV = "development";
process.env.STRIPE_SECRET_KEY = "sk_test_sub007_local";
process.env.STRIPE_PRICE_BASIC = "price_sub007_basic";
process.env.STRIPE_PRICE_BUSINESS = "price_sub007_business";
process.env.STRIPE_PRICE_PROFESSIONAL = "price_sub007_professional";
process.env.STRIPE_PORTAL_CONFIGURATION_ID = "bpc_sub007_portal";
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { createBusinessCustomer, createStripeClient } = await import("@cleaning-platform/billing");
const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { requestSubscriptionUpgrade } = await import("../dist/request-subscription-upgrade.js");
const { signIn } = await import("../dist/sign-in.js");
const {
  applyVerifiedStripeEvent,
  processedEventIdForBusinessOrder,
  processedEventIdForStripeEvent,
} = await import("../dist/stripe-webhook.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const catalog = {
  BASIC: "price_sub007_basic",
  BUSINESS: "price_sub007_business",
  PROFESSIONAL: "price_sub007_professional",
};
const stripeEventIds = [
  "evt_sub007_higher",
  "evt_sub007_lower",
  "evt_sub007_mark",
  "evt_sub007_old",
];

after(async () => {
  const businessIds = adminValue(
    `SELECT coalesce(string_agg(DISTINCT r."businessId"::text, ','), '') FROM "UserRole" r JOIN "User" u ON u.id = r."userId" WHERE u.email ILIKE 'sub007-%@example.test'`,
  )
    .split(",")
    .filter((id) => id !== "");
  await prisma.processedEvent.deleteMany({
    where: {
      eventId: {
        in: [
          ...stripeEventIds.map((id) => processedEventIdForStripeEvent(id)),
          ...businessIds.map((id) => processedEventIdForBusinessOrder(id)),
        ],
      },
    },
  });
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "sub007-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("subscription upgrade", { concurrency: 1, timeout: 120000 }, () => {
  it("asks Stripe for a higher plan and stores it when the webhook confirms", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email, "BUSINESS"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);
    const calls = [];
    let fail = true;
    const upgrade = async (input) => {
      calls.push(input);
      if (fail) {
        throw new Error("stripe down");
      }
    };

    const missing = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
      upgrade,
    );
    assert.deepEqual(missing, { error: "subscription" });
    assert.equal(calls.length, 0);

    await storeSubscription(before.businessId, before.id, {
      status: "active",
      stripeCustomerId: "cus_sub007_owner",
      stripeSubscriptionId: "sub_sub007_owner",
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
    });
    const same = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "BUSINESS" },
      upgrade,
    );
    assert.deepEqual(same, { error: "plan" });
    const lower = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "BASIC" },
      upgrade,
    );
    assert.deepEqual(lower, { error: "plan" });
    const unknown = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "GOLD" },
      upgrade,
    );
    assert.deepEqual(unknown, { error: "plan" });
    assert.equal(calls.length, 0);

    await storeSubscription(before.businessId, before.id, { status: "canceled" });
    const canceled = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
      upgrade,
    );
    assert.deepEqual(canceled, { error: "subscription" });
    assert.equal(calls.length, 0);
    await storeSubscription(before.businessId, before.id, { status: "active" });

    await assert.rejects(
      () =>
        requestSubscriptionUpgrade(
          { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
          upgrade,
        ),
      /stripe down/,
    );
    let stored = await subscriptionFor(email);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(calls.length, 1);

    const employeeEmail = uniqueEmail("cleaner");
    const employee = await prisma.user.create({
      data: {
        name: "Casey Cleaner",
        email: employeeEmail,
        passwordHash: hashPassword(password),
        accountStatus: "ACTIVE",
      },
      select: { id: true },
    });
    const employeeRole = await addRole(employee.id, before.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const forbidden = await requestSubscriptionUpgrade(
      { sessionId: employeeSession, membershipId: employeeRole, plan: "PROFESSIONAL" },
      upgrade,
    );
    assert.deepEqual(forbidden, { error: "forbidden" });

    const otherEmail = uniqueEmail("other");
    await registerOwner(sample(otherEmail, "BASIC", "Open Cleaning Pty Ltd"));
    const other = await signIn({ email: otherEmail, password });
    assert.equal(other.outcome, "signed-in");
    const crossed = await requestSubscriptionUpgrade(
      { sessionId: other.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
      upgrade,
    );
    assert.deepEqual(crossed, { error: "session" });
    assert.equal(calls.length, 1);

    await setBusinessStatus(before.businessId, "INACTIVE");
    fail = false;
    const requested = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
      upgrade,
    );
    assert.deepEqual(requested, { outcome: "requested" });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].subscriptionId, "sub_sub007_owner");
    assert.equal(calls[1].currentPriceId, "price_sub007_business");
    assert.equal(calls[1].nextPriceId, "price_sub007_professional");
    assert.equal(calls[1].idempotencyKey, `upgrade-${before.businessId.toLowerCase()}-PROFESSIONAL`);
    stored = await subscriptionFor(email);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(businessStatus(before.businessId), "INACTIVE");
    assert.equal(subscriptionCount(email), 1);
    await setBusinessStatus(before.businessId, "ACTIVE");

    const repeat = await requestSubscriptionUpgrade(
      { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
      upgrade,
    );
    assert.deepEqual(repeat, { outcome: "requested" });
    assert.equal(calls.length, 3);
    assert.equal(calls[2].idempotencyKey, calls[1].idempotencyKey);
    stored = await subscriptionFor(email);
    assert.equal(stored.plan, "BUSINESS");

    const confirmed = await applyVerifiedStripeEvent(
      subscriptionEvent("evt_sub007_higher", before.businessId, {
        subscriptionId: "sub_sub007_owner",
        customer: "cus_sub007_owner",
        status: "active",
        priceId: "price_sub007_professional",
        created: 1_700_000_300,
      }),
      catalog,
    );
    assert.equal(confirmed.outcome, "updated");
    stored = await subscriptionFor(email);
    assert.equal(stored.plan, "PROFESSIONAL");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeSubscriptionId, "sub_sub007_owner");
    assert.equal(businessStatus(before.businessId), "ACTIVE");

    const replay = await applyVerifiedStripeEvent(
      subscriptionEvent("evt_sub007_higher", before.businessId, {
        subscriptionId: "sub_sub007_owner",
        customer: "cus_sub007_owner",
        status: "active",
        priceId: "price_sub007_professional",
        created: 1_700_000_300,
      }),
      catalog,
    );
    assert.equal(replay.outcome, "already-processed");
    stored = await subscriptionFor(email);
    assert.equal(stored.plan, "PROFESSIONAL");

    const lowered = await applyVerifiedStripeEvent(
      invoiceEvent("evt_sub007_lower", before.businessId, {
        subscriptionId: "sub_sub007_owner",
        customer: "cus_sub007_owner",
        priceId: "price_sub007_business",
        periodEnd: 1_900_000_000,
        created: 1_700_000_400,
      }),
      catalog,
    );
    assert.equal(lowered.outcome, "updated");
    stored = await subscriptionFor(email);
    assert.equal(stored.plan, "PROFESSIONAL");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1900000000");

    const plainEmail = uniqueEmail("plain");
    await registerOwner(sample(plainEmail, "BASIC", "Plain Cleaning Pty Ltd"));
    const plain = await subscriptionFor(plainEmail);
    await storeSubscription(plain.businessId, plain.id, {
      status: "active",
      stripeCustomerId: "cus_sub007_plain",
      stripeSubscriptionId: "sub_sub007_plain",
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
    });
    const marked = await applyVerifiedStripeEvent(
      subscriptionEvent("evt_sub007_mark", plain.businessId, {
        subscriptionId: "sub_sub007_plain",
        customer: "cus_sub007_plain",
        status: "active",
        priceId: "price_sub007_basic",
        created: 1_700_000_200,
      }),
      catalog,
    );
    assert.equal(marked.outcome, "updated");
    const older = await applyVerifiedStripeEvent(
      subscriptionEvent("evt_sub007_old", plain.businessId, {
        subscriptionId: "sub_sub007_plain",
        customer: "cus_sub007_plain",
        status: "active",
        priceId: "price_sub007_professional",
        created: 1_700_000_100,
      }),
      catalog,
    );
    assert.equal(older.outcome, "ignored");
    const plainStored = await subscriptionFor(plainEmail);
    assert.equal(plainStored.plan, "BASIC");
    assert.equal(plainStored.status, "active");
    assert.equal(plainStored.currentPeriodEnd, "1800000000");
  });

  it("refuses an upgrade request that is not from the owner", async () => {
    useFakeCatalog();
    const email = uniqueEmail("route");
    await registerOwner(sample(email, "BUSINESS", "Route Cleaning Pty Ltd"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const stored = await subscriptionFor(email);
    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/subscription/upgrade",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });

    const employee = await prisma.user.create({
      data: {
        name: "Casey Cleaner",
        email: uniqueEmail("route-cleaner"),
        passwordHash: "stored",
        accountStatus: "ACTIVE",
      },
      select: { id: true },
    });
    const employeeRole = await addRole(employee.id, stored.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const rejected = await app.inject({
      method: "POST",
      url: "/subscription/upgrade",
      headers: { "content-type": "application/json" },
      payload: { sessionId: employeeSession, membershipId: employeeRole, plan: "PROFESSIONAL" },
    });
    assert.equal(rejected.statusCode, 403);
    assert.deepEqual(rejected.json(), { error: "forbidden" });
    assert.equal(businessStatus(stored.businessId), "ACTIVE");
    assert.equal((await subscriptionFor(email)).plan, "BUSINESS");

    const waiting = await app.inject({
      method: "POST",
      url: "/subscription/upgrade",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "PROFESSIONAL" },
    });
    assert.equal(waiting.statusCode, 409);
    assert.deepEqual(waiting.json(), { error: "subscription" });
    assert.equal(waiting.body.includes("price_"), false);
    assert.equal(waiting.body.includes("sk_"), false);

    await storeSubscription(stored.businessId, stored.id, {
      stripeCustomerId: "cus_sub007_route",
      stripeSubscriptionId: "sub_sub007_route",
    });
    const held = await app.inject({
      method: "POST",
      url: "/subscription/upgrade",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId, plan: "BASIC" },
    });
    await app.close();
    assert.equal(held.statusCode, 409);
    assert.deepEqual(held.json(), { error: "plan" });
    const after = await subscriptionFor(email);
    assert.equal(after.plan, "BUSINESS");
    assert.equal(after.status, "incomplete");
    assert.equal(subscriptionCount(email), 1);
  });

  it("changes the sandbox price and leaves the stored plan until the webhook", async () => {
    useSandbox();
    const email = uniqueEmail("live");
    await registerOwner(sample(email, "BASIC", "Live Cleaning Pty Ltd"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);
    const stripe = createStripeClient(process.env.STRIPE_SECRET_KEY);
    let stripeSubscriptionId = null;
    try {
      const customerId = await createBusinessCustomer(stripe, {
        businessId: before.businessId,
        businessName: "Live Cleaning Pty Ltd",
        ownerEmail: email,
        idempotencyKey: `customer-${before.businessId}`,
      });
      const paymentMethod = await stripe.paymentMethods.create({
        type: "card",
        card: { token: "tok_visa" },
      });
      await stripe.paymentMethods.attach(paymentMethod.id, { customer: customerId });
      const created = await stripe.subscriptions.create(
        {
          customer: customerId,
          items: [{ price: process.env.STRIPE_PRICE_BASIC }],
          default_payment_method: paymentMethod.id,
          metadata: { businessId: before.businessId },
        },
        { idempotencyKey: `subscription-${before.businessId}` },
      );
      assert.equal(created.status, "active");
      stripeSubscriptionId = created.id;
      await storeSubscription(before.businessId, before.id, {
        status: "active",
        stripeCustomerId: customerId,
        stripeSubscriptionId: created.id,
        currentPeriodEnd: new Date(1_800_000_000 * 1000),
      });
      const requested = await requestSubscriptionUpgrade({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
        plan: "BUSINESS",
      });
      assert.deepEqual(requested, { outcome: "requested" });
      const remote = await stripe.subscriptions.retrieve(created.id);
      const prices = remote.items.data.map((item) =>
        typeof item.price === "string" ? item.price : item.price.id,
      );
      assert.equal(prices.includes(process.env.STRIPE_PRICE_BUSINESS), true);
      assert.equal(prices.includes(process.env.STRIPE_PRICE_BASIC), false);
      const stored = await subscriptionFor(email);
      assert.equal(stored.id, before.id);
      assert.equal(stored.plan === "BASIC" || stored.plan === "BUSINESS", true);
      assert.equal(stored.stripeSubscriptionId, created.id);
      assert.equal(businessStatus(before.businessId), "ACTIVE");
      assert.equal(subscriptionCount(email), 1);
    } catch (error) {
      throw new Error(safeStripeMessage(error));
    } finally {
      if (stripeSubscriptionId !== null) {
        await stripe.subscriptions.cancel(stripeSubscriptionId).catch(() => {});
      }
    }
  });
});

function sample(email, plan, legalName = "Ada Cleaning Pty Ltd") {
  return {
    plan,
    name: "Ada Owner",
    email,
    password,
    legalName,
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  };
}

function uniqueEmail(label) {
  return `sub007-${label}-${randomUUID()}@example.test`;
}

function useFakeCatalog() {
  process.env.APP_ENV = "development";
  process.env.STRIPE_SECRET_KEY = "sk_test_sub007_local";
  process.env.STRIPE_PRICE_BASIC = catalog.BASIC;
  process.env.STRIPE_PRICE_BUSINESS = catalog.BUSINESS;
  process.env.STRIPE_PRICE_PROFESSIONAL = catalog.PROFESSIONAL;
  process.env.STRIPE_PORTAL_CONFIGURATION_ID = "bpc_sub007_portal";
}

function useSandbox() {
  const key = fileValues.STRIPE_SECRET_KEY || "";
  if (!key.startsWith("sk_test_")) {
    throw new Error("Stripe upgrade is not configured.");
  }
  process.env.APP_ENV = "development";
  process.env.STRIPE_SECRET_KEY = key;
  process.env.STRIPE_PRICE_BASIC = fileValues.STRIPE_PRICE_BASIC || "";
  process.env.STRIPE_PRICE_BUSINESS = fileValues.STRIPE_PRICE_BUSINESS || "";
  process.env.STRIPE_PRICE_PROFESSIONAL = fileValues.STRIPE_PRICE_PROFESSIONAL || "";
  process.env.STRIPE_PORTAL_CONFIGURATION_ID = fileValues.STRIPE_PORTAL_CONFIGURATION_ID || "";
}

function safeStripeMessage(error) {
  const message = error instanceof Error ? error.message : "Stripe upgrade could not be completed.";
  if (message.includes("sk_") || message.includes("rk_") || message.includes("whsec_") || message.includes("sub_")) {
    return "Stripe upgrade could not be completed.";
  }
  return message;
}

function subscriptionEvent(eventId, businessId, input) {
  return {
    id: eventId,
    object: "event",
    api_version: "2026-11-18.endive",
    created: input.created,
    type: "customer.subscription.updated",
    data: {
      object: {
        id: input.subscriptionId,
        object: "subscription",
        customer: input.customer,
        status: input.status,
        metadata: { businessId },
        items: {
          data: [{ price: { id: input.priceId }, current_period_end: 1_800_000_000 }],
        },
      },
    },
  };
}

function invoiceEvent(eventId, businessId, input) {
  return {
    id: eventId,
    object: "event",
    api_version: "2026-11-18.endive",
    created: input.created,
    type: "invoice.paid",
    data: {
      object: {
        id: eventId,
        object: "invoice",
        customer: input.customer,
        metadata: { businessId },
        parent: { subscription_details: { subscription: input.subscriptionId } },
        lines: {
          data: [{ price: { id: input.priceId }, period: { end: input.periodEnd } }],
        },
      },
    },
  };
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

async function storeSubscription(businessId, subscriptionId, data) {
  await withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.subscription.update({ where: { id: subscriptionId }, data }),
  );
}

async function setBusinessStatus(businessId, status) {
  await withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.business.update({ where: { id: businessId }, data: { status } }),
  );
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

function businessStatus(businessId) {
  return adminValue(`SELECT status FROM "Business" WHERE id = '${businessId}'`);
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub007-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg("businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
  END IF;
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "BusinessOwnerProfile" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub007-%@example.test') THEN
    RAISE EXCEPTION 'sub007 users remain';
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
