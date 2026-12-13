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
process.env.STRIPE_SECRET_KEY = "sk_test_sub013_local";
process.env.STRIPE_PRICE_BASIC = "price_sub013_basic";
process.env.STRIPE_PRICE_BUSINESS = "price_sub013_business";
process.env.STRIPE_PRICE_PROFESSIONAL = "price_sub013_professional";
process.env.STRIPE_PORTAL_CONFIGURATION_ID = "bpc_sub013_portal";
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { createBusinessCustomer, createStripeClient } = await import("@cleaning-platform/billing");
const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { enforceSubscription } = await import("../dist/entitlement.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const { startSubscriptionCheckout } = await import("../dist/start-subscription-checkout.js");
const {
  applyVerifiedStripeEvent,
  processedEventIdForBusinessOrder,
  processedEventIdForStripeEvent,
} = await import("../dist/stripe-webhook.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const catalog = {
  BASIC: "price_sub013_basic",
  BUSINESS: "price_sub013_business",
  PROFESSIONAL: "price_sub013_professional",
};
const checkoutUrl = "https://checkout.stripe.com/c/pay/cs_test_sub013";
const stripeEventIds = [
  "evt_sub013_checkout",
  "evt_sub013_active",
  "evt_sub013_old",
  "evt_sub013_paid",
];

after(async () => {
  const businessIds = adminValue(
    `SELECT coalesce(string_agg(DISTINCT r."businessId"::text, ','), '') FROM "UserRole" r JOIN "User" u ON u.id = r."userId" WHERE u.email ILIKE 'sub013-%@example.test'`,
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
    where: { email: { startsWith: "sub013-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("subscription reactivation", { concurrency: 1, timeout: 120000 }, () => {
  it("resumes Checkout for the same customer and waits for the paid invoice", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);
    const calls = { customers: 0, checkouts: 0 };
    let fail = false;
    const clients = {
      createCustomer: async () => {
        calls.customers += 1;
        return "cus_sub013_new";
      },
      createCheckout: async (input) => {
        calls.checkouts += 1;
        assert.equal(input.customerId, "cus_sub013_owner");
        assert.equal(input.plan, "BUSINESS");
        assert.equal(input.businessId, before.businessId);
        if (fail) {
          throw new Error("stripe down");
        }
        return { url: checkoutUrl };
      },
    };

    for (const status of ["active", "past_due", "unpaid"]) {
      await storeSubscription(before.businessId, before.id, {
        status,
        stripeCustomerId: "cus_sub013_owner",
        stripeSubscriptionId: "sub_sub013_previous",
      });
      const refused = await startSubscriptionCheckout(
        { sessionId: opened.sessionId, membershipId: opened.membershipId },
        clients,
      );
      assert.deepEqual(refused, { error: "subscription" });
    }
    await storeSubscription(before.businessId, before.id, {
      status: "canceled",
      stripeCustomerId: null,
      stripeSubscriptionId: "sub_sub013_previous",
    });
    const missingCustomer = await startSubscriptionCheckout(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      clients,
    );
    assert.deepEqual(missingCustomer, { error: "subscription" });
    assert.equal(calls.customers, 0);
    assert.equal(calls.checkouts, 0);

    await storeSubscription(before.businessId, before.id, {
      status: "canceled",
      stripeCustomerId: "cus_sub013_owner",
      stripeSubscriptionId: "sub_sub013_previous",
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
    });
    fail = true;
    await assert.rejects(
      () =>
        startSubscriptionCheckout(
          { sessionId: opened.sessionId, membershipId: opened.membershipId },
          clients,
        ),
      /stripe down/,
    );
    let stored = await subscriptionFor(email);
    assert.equal(stored.status, "canceled");
    assert.equal(stored.stripeCustomerId, "cus_sub013_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub013_previous");
    assert.equal(calls.customers, 0);
    assert.equal(calls.checkouts, 1);

    const employee = await prisma.user.create({
      data: {
        name: "Casey Cleaner",
        email: uniqueEmail("cleaner"),
        passwordHash: "stored",
        accountStatus: "ACTIVE",
      },
      select: { id: true },
    });
    const employeeRole = await addRole(employee.id, before.businessId, "CLEANER");
    const employeeSession = await openSession(employee.id);
    const forbidden = await startSubscriptionCheckout(
      { sessionId: employeeSession, membershipId: employeeRole },
      clients,
    );
    assert.deepEqual(forbidden, { error: "forbidden" });

    const otherEmail = uniqueEmail("other");
    await registerOwner(sample(otherEmail, "Open Cleaning Pty Ltd"));
    const other = await signIn({ email: otherEmail, password });
    assert.equal(other.outcome, "signed-in");
    const crossed = await startSubscriptionCheckout(
      { sessionId: other.sessionId, membershipId: opened.membershipId },
      clients,
    );
    assert.deepEqual(crossed, { error: "session" });
    assert.equal(calls.customers, 0);
    assert.equal(calls.checkouts, 1);

    fail = false;
    const started = await startSubscriptionCheckout(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      clients,
    );
    assert.deepEqual(started, { outcome: "started", url: checkoutUrl });
    stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "canceled");
    assert.equal(stored.stripeCustomerId, "cus_sub013_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub013_previous");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(subscriptionCount(email), 1);
    assert.equal(calls.customers, 0);
    assert.equal(calls.checkouts, 2);
    let channels = await enforceSubscription(verifiedBusinessId(before.businessId));
    assert.equal(channels.operationalAccess, false);

    const checkout = await applyVerifiedStripeEvent(
      checkoutEvent("evt_sub013_checkout", before.businessId, 1_700_000_300),
      catalog,
    );
    assert.equal(checkout.outcome, "updated");
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "canceled");
    assert.equal(stored.stripeSubscriptionId, "sub_sub013_new");
    assert.equal(stored.currentPeriodEnd, "1800000000");

    const markedActive = await applyVerifiedStripeEvent(
      subscriptionEvent("evt_sub013_active", before.businessId, {
        subscriptionId: "sub_sub013_new",
        customer: "cus_sub013_owner",
        status: "active",
        priceId: "price_sub013_business",
        created: 1_700_000_400,
      }),
      catalog,
    );
    assert.equal(markedActive.outcome, "updated");
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "canceled");
    assert.equal(stored.plan, "BUSINESS");

    const older = await applyVerifiedStripeEvent(
      invoiceEvent("evt_sub013_old", before.businessId, {
        subscriptionId: "sub_sub013_oldpaid",
        customer: "cus_sub013_old",
        priceId: "price_sub013_basic",
        periodEnd: 1_900_000_000,
        created: 1_700_000_100,
      }),
      catalog,
    );
    assert.equal(older.outcome, "ignored");
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "canceled");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.stripeSubscriptionId, "sub_sub013_new");
    assert.equal(stored.stripeCustomerId, "cus_sub013_owner");
    assert.equal(stored.currentPeriodEnd, "1800000000");

    const paid = await applyVerifiedStripeEvent(
      invoiceEvent("evt_sub013_paid", before.businessId, {
        subscriptionId: "sub_sub013_new",
        customer: "cus_sub013_owner",
        priceId: "price_sub013_business",
        periodEnd: 1_900_000_000,
        created: 1_700_000_500,
      }),
      catalog,
    );
    assert.equal(paid.outcome, "updated");
    stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.stripeCustomerId, "cus_sub013_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub013_new");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    assert.equal(subscriptionCount(email), 1);
    channels = await enforceSubscription(verifiedBusinessId(before.businessId));
    assert.deepEqual(channels, {
      operationalAccess: true,
      notificationCentre: true,
      push: false,
    });
    const restored = await signIn({ email, password });
    assert.equal(restored.outcome, "signed-in");
    assert.equal(restored.access, "operations");
    assert.equal(restored.businessInactive, false);

    await withBusinessContext(verifiedBusinessId(before.businessId), (tx) =>
      tx.business.update({
        where: { id: before.businessId },
        data: { status: "INACTIVE" },
      }),
    );
    const limited = await signIn({ email, password });
    assert.equal(limited.outcome, "signed-in");
    assert.equal(limited.access, "owner-limited");
    assert.equal(limited.businessInactive, true);
    assert.equal(businessStatus(before.businessId), "INACTIVE");
    assert.equal((await subscriptionFor(email)).status, "active");
  });

  it("refuses reactivation that is not from the owner", async () => {
    useFakeCatalog();
    const email = uniqueEmail("route");
    await registerOwner(sample(email, "Route Cleaning Pty Ltd"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const stored = await subscriptionFor(email);
    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/subscription/checkout",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });

    await storeSubscription(stored.businessId, stored.id, {
      status: "canceled",
      stripeCustomerId: null,
    });
    const waiting = await app.inject({
      method: "POST",
      url: "/subscription/checkout",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId },
    });
    assert.equal(waiting.statusCode, 409);
    assert.deepEqual(waiting.json(), { error: "subscription" });
    assert.equal(waiting.body.includes("price_"), false);
    assert.equal(waiting.body.includes("sk_"), false);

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
      url: "/subscription/checkout",
      headers: { "content-type": "application/json" },
      payload: { sessionId: employeeSession, membershipId: employeeRole },
    });
    await app.close();
    assert.equal(rejected.statusCode, 403);
    assert.deepEqual(rejected.json(), { error: "forbidden" });
    assert.equal((await subscriptionFor(email)).status, "canceled");
    assert.equal(subscriptionCount(email), 1);
  });

  it("opens sandbox Checkout for the same customer and leaves the row canceled", async () => {
    useSandbox();
    const email = uniqueEmail("live");
    await registerOwner(sample(email, "Live Cleaning Pty Ltd"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const before = await subscriptionFor(email);
    const stripe = createStripeClient(process.env.STRIPE_SECRET_KEY);
    let customerId = null;
    try {
      customerId = await createBusinessCustomer(stripe, {
        businessId: before.businessId,
        businessName: "Live Cleaning Pty Ltd",
        ownerEmail: email,
        idempotencyKey: `customer-${before.businessId}`,
      });
      await storeSubscription(before.businessId, before.id, {
        status: "canceled",
        stripeCustomerId: customerId,
        stripeSubscriptionId: "sub_sub013_live_previous",
        currentPeriodEnd: new Date(1_800_000_000 * 1000),
      });
      const started = await startSubscriptionCheckout({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
      });
      assert.equal(started.outcome, "started");
      assert.equal(started.url.startsWith("https://checkout.stripe.com/"), true);
      const sessionId = checkoutSessionId(started.url);
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      assert.equal(session.customer, customerId);
      assert.equal(session.mode, "subscription");
      const stored = await subscriptionFor(email);
      assert.equal(stored.id, before.id);
      assert.equal(stored.status, "canceled");
      assert.equal(stored.plan, "BUSINESS");
      assert.equal(stored.stripeCustomerId, customerId);
      assert.equal(stored.stripeSubscriptionId, "sub_sub013_live_previous");
      assert.equal(subscriptionCount(email), 1);
      assert.equal(businessStatus(before.businessId), "ACTIVE");
      if (session.status === "open") {
        await stripe.checkout.sessions.expire(session.id);
      }
    } catch (error) {
      throw new Error(safeStripeMessage(error));
    }
  });
});

function sample(email, legalName = "Ada Cleaning Pty Ltd") {
  return {
    plan: "BUSINESS",
    name: "Ada Owner",
    email,
    password,
    legalName,
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  };
}

function uniqueEmail(label) {
  return `sub013-${label}-${randomUUID()}@example.test`;
}

function useFakeCatalog() {
  process.env.APP_ENV = "development";
  process.env.STRIPE_SECRET_KEY = "sk_test_sub013_local";
  process.env.STRIPE_PRICE_BASIC = catalog.BASIC;
  process.env.STRIPE_PRICE_BUSINESS = catalog.BUSINESS;
  process.env.STRIPE_PRICE_PROFESSIONAL = catalog.PROFESSIONAL;
  process.env.STRIPE_PORTAL_CONFIGURATION_ID = "bpc_sub013_portal";
  delete process.env.APP_PUBLIC_ORIGIN;
}

function useSandbox() {
  const key = fileValues.STRIPE_SECRET_KEY || "";
  if (!key.startsWith("sk_test_")) {
    throw new Error("Stripe reactivation is not configured.");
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
  const message = error instanceof Error ? error.message : "Stripe reactivation could not be completed.";
  if (
    message.includes("sk_") ||
    message.includes("rk_") ||
    message.includes("whsec_") ||
    message.includes("cus_") ||
    message.includes("cs_")
  ) {
    return "Stripe reactivation could not be completed.";
  }
  return message;
}

function checkoutSessionId(url) {
  const match = url.match(/cs_(?:test|live)_[A-Za-z0-9]+/);
  if (match === null) {
    throw new Error("Stripe did not return a Checkout session.");
  }
  return match[0];
}

function checkoutEvent(eventId, businessId, created) {
  return {
    id: eventId,
    object: "event",
    api_version: "2026-11-18.endive",
    created,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_sub013",
        object: "checkout.session",
        mode: "subscription",
        payment_status: "paid",
        customer: "cus_sub013_owner",
        subscription: "sub_sub013_new",
        metadata: { businessId },
        client_reference_id: businessId,
      },
    },
  };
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub013-%@example.test';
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub013-%@example.test') THEN
    RAISE EXCEPTION 'sub013 users remain';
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
