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
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { createBusinessCustomer, createStripeClient } = await import("@cleaning-platform/billing");
const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { issueAccessToken } = await import("../dist/access-token.js");
const { authorizeOperationalAccess } = await import("../dist/authorize-operation.js");
const { buildApp } = await import("../dist/app.js");
const { readOwnerSubscription } = await import("../dist/confirm-subscription-plan.js");
const { deactivateBusiness } = await import("../dist/deactivate-business.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const {
  applyVerifiedStripeEvent,
  processedEventIdForBusinessOrder,
  processedEventIdForStripeEvent,
} = await import("../dist/stripe-webhook.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const signingKey = "bus007-signing-key";
const catalog = {
  BASIC: "price_bus007_basic",
  BUSINESS: "price_bus007_business",
  PROFESSIONAL: "price_bus007_professional",
};

after(async () => {
  const businessIds = adminValue(
    `SELECT coalesce(string_agg(DISTINCT r."businessId"::text, ','), '') FROM "UserRole" r JOIN "User" u ON u.id = r."userId" WHERE u.email ILIKE 'bus007-%@example.test'`,
  )
    .split(",")
    .filter((id) => id !== "");
  await prisma.processedEvent.deleteMany({
    where: {
      eventId: {
        in: [
          processedEventIdForStripeEvent("evt_bus007_deleted"),
          ...businessIds.map((id) => processedEventIdForBusinessOrder(id)),
        ],
      },
    },
  });
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "bus007-", mode: "insensitive" } },
  });
  const jobs = Number(
    adminValue(
      `SELECT count(*) FROM "OutboxEvent" o WHERE o."deduplicationKey" LIKE 'sub012-cancel-%' AND o."businessId" IN (SELECT r."businessId" FROM "UserRole" r JOIN "User" u ON u.id = r."userId" WHERE u.email ILIKE 'bus007-%@example.test')`,
    ),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
  assert.equal(jobs, 0);
});

describe("business deactivation", { concurrency: 1, timeout: 120000 }, () => {
  it("deactivates the business before Stripe confirms cancellation", async () => {
    const email = uniqueEmail("owner");
    const created = await registerOwner(sample(email, "BUSINESS"));
    assert.equal(created.outcome, "registered");
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    assert.equal(opened.businessInactive, false);
    const before = await subscriptionFor(email);
    const calls = [];
    let fail = true;
    const cancel = async (input) => {
      calls.push(input);
      if (fail) {
        throw new Error("stripe down");
      }
    };

    await storeSubscription(before.businessId, before.id, {
      status: "active",
      stripeCustomerId: "cus_bus007_owner",
      stripeSubscriptionId: "sub_bus007_owner",
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
    });
    const otherEmail = uniqueEmail("other");
    await registerOwner(sample(otherEmail, "BASIC", "Open Cleaning Pty Ltd"));
    const other = await signIn({ email: otherEmail, password });
    assert.equal(other.outcome, "signed-in");
    const otherRow = await subscriptionFor(otherEmail);
    await storeSubscription(otherRow.businessId, otherRow.id, { status: "active" });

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
    const openRole = await addRole(employee.id, otherRow.businessId, "CLEANER");
    const entered = await signIn({
      email: employeeEmail,
      password,
      membershipId: employeeRole,
    });
    assert.equal(entered.outcome, "signed-in");
    assert.equal(entered.access, "operations");

    const deactivated = await deactivateBusiness(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      cancel,
    );
    assert.deepEqual(deactivated, { outcome: "deactivated" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].subscriptionId, "sub_bus007_owner");
    assert.equal(calls[0].idempotencyKey, `cancel-${before.businessId.toLowerCase()}`);
    let stored = await subscriptionFor(email);
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeSubscriptionId, "sub_bus007_owner");
    assert.equal(businessStatus(before.businessId), "INACTIVE");
    assert.equal(deactivationCount(before.businessId), 1);
    assert.equal(cancelCount(before.businessId), 1);
    assert.equal(outboxState(before.businessId), "PENDING|1|Stripe cancellation was not accepted.");
    assert.equal(subscriptionCount(email), 1);

    const closedAccess = await authorizeOperationalAccess({
      accessToken: issueAccessToken(entered.sessionId, signingKey).token,
      membershipId: employeeRole,
      signingKey,
    });
    assert.deepEqual(closedAccess, { error: "business" });
    const openAccess = await authorizeOperationalAccess({
      accessToken: issueAccessToken(entered.sessionId, signingKey).token,
      membershipId: openRole,
      signingKey,
    });
    assert.equal(openAccess.outcome, "allowed");
    assert.equal(openAccess.businessId, otherRow.businessId);

    const billing = await readOwnerSubscription({
      sessionId: opened.sessionId,
      membershipId: opened.membershipId,
    });
    assert.deepEqual(billing, {
      plan: "BUSINESS",
      status: "active",
      currentPeriodEnd: "2027-01-15T08:00:00.000Z",
    });

    const forbidden = await deactivateBusiness(
      { sessionId: entered.sessionId, membershipId: employeeRole },
      cancel,
    );
    assert.deepEqual(forbidden, { error: "forbidden" });
    assert.equal(calls.length, 1);

    const crossed = await deactivateBusiness(
      { sessionId: other.sessionId, membershipId: opened.membershipId },
      cancel,
    );
    assert.deepEqual(crossed, { error: "session" });

    const plainEmail = uniqueEmail("plain");
    await registerOwner(sample(plainEmail, "BASIC", "Plain Cleaning Pty Ltd"));
    const plain = await signIn({ email: plainEmail, password });
    assert.equal(plain.outcome, "signed-in");
    const plainRow = await subscriptionFor(plainEmail);
    const plainClosed = await deactivateBusiness(
      { sessionId: plain.sessionId, membershipId: plain.membershipId },
      cancel,
    );
    assert.deepEqual(plainClosed, { outcome: "deactivated" });
    assert.equal(calls.length, 1);
    assert.equal(businessStatus(plainRow.businessId), "INACTIVE");
    assert.equal(deactivationCount(plainRow.businessId), 1);
    assert.equal(cancelCount(plainRow.businessId), 0);
    assert.equal(outboxState(plainRow.businessId), "");
    const plainAgain = await deactivateBusiness(
      { sessionId: plain.sessionId, membershipId: plain.membershipId },
      cancel,
    );
    assert.deepEqual(plainAgain, { outcome: "deactivated" });
    assert.equal(deactivationCount(plainRow.businessId), 1);
    const plainStored = await subscriptionFor(plainEmail);
    assert.equal(plainStored.status, "incomplete");
    assert.equal(subscriptionCount(plainEmail), 1);

    const blocked = await signIn({ email: employeeEmail, password });
    assert.equal(blocked.outcome, "choose");
    const closed = blocked.memberships.find((membership) => membership.id === employeeRole);
    const open = blocked.memberships.find((membership) => membership.id === openRole);
    assert.equal(closed.selectable, false);
    assert.equal(closed.notice, "business-inactive");
    assert.equal(open.selectable, true);
    const resumed = await signIn({
      email: employeeEmail,
      password,
      membershipId: open.id,
    });
    assert.equal(resumed.outcome, "signed-in");
    assert.equal(resumed.access, "operations");
    assert.equal(resumed.businessInactive, false);

    fail = false;
    const sent = await deactivateBusiness(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      cancel,
    );
    assert.deepEqual(sent, { outcome: "deactivated" });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].idempotencyKey, calls[0].idempotencyKey);
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(businessStatus(before.businessId), "INACTIVE");
    assert.equal(deactivationCount(before.businessId), 1);
    assert.equal(cancelCount(before.businessId), 1);
    assert.equal(outboxState(before.businessId).startsWith("PUBLISHED|2|"), true);

    const repeat = await deactivateBusiness(
      { sessionId: opened.sessionId, membershipId: opened.membershipId },
      cancel,
    );
    assert.deepEqual(repeat, { outcome: "deactivated" });
    assert.equal(calls.length, 2);
    assert.equal(deactivationCount(before.businessId), 1);

    const confirmed = await applyVerifiedStripeEvent(
      {
        id: "evt_bus007_deleted",
        object: "event",
        api_version: "2026-11-18.endive",
        created: Math.floor(Date.now() / 1000),
        type: "customer.subscription.deleted",
        data: {
          object: {
            id: "sub_bus007_owner",
            object: "subscription",
            customer: "cus_bus007_owner",
            status: "canceled",
            metadata: { businessId: before.businessId },
            items: { data: [] },
          },
        },
      },
      catalog,
    );
    assert.equal(confirmed.outcome, "updated");
    stored = await subscriptionFor(email);
    assert.equal(stored.status, "canceled");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(businessStatus(before.businessId), "INACTIVE");
    assert.equal(subscriptionCount(email), 1);

    const limited = await signIn({ email, password });
    assert.equal(limited.outcome, "signed-in");
    assert.equal(limited.access, "owner-limited");
    assert.equal(limited.businessInactive, true);
    const otherStored = await subscriptionFor(otherEmail);
    assert.equal(otherStored.status, "active");
    assert.equal(businessStatus(otherRow.businessId), "ACTIVE");
  });

  it("refuses a deactivation request that is not from the owner", async () => {
    const email = uniqueEmail("route");
    await registerOwner(sample(email, "BASIC", "Route Cleaning Pty Ltd"));
    const opened = await signIn({ email, password });
    assert.equal(opened.outcome, "signed-in");
    const stored = await subscriptionFor(email);
    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/business/deactivate",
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
      url: "/business/deactivate",
      headers: { "content-type": "application/json" },
      payload: { sessionId: employeeSession, membershipId: employeeRole },
    });
    assert.equal(rejected.statusCode, 403);
    assert.deepEqual(rejected.json(), { error: "forbidden" });
    assert.equal(businessStatus(stored.businessId), "ACTIVE");
    assert.equal(deactivationCount(stored.businessId), 0);

    const accepted = await app.inject({
      method: "POST",
      url: "/business/deactivate",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId },
    });
    assert.equal(accepted.statusCode, 200);
    assert.deepEqual(accepted.json(), { outcome: "deactivated" });
    assert.equal(accepted.body.includes("sub_"), false);
    assert.equal(accepted.body.includes("sk_"), false);
    assert.equal(businessStatus(stored.businessId), "INACTIVE");
    assert.equal(deactivationCount(stored.businessId), 1);
    assert.equal(cancelCount(stored.businessId), 0);
    assert.equal(outboxState(stored.businessId), "");
    const after = await subscriptionFor(email);
    assert.equal(after.status, "incomplete");
    assert.equal(after.plan, "BASIC");
    assert.equal(subscriptionCount(email), 1);

    const again = await app.inject({
      method: "POST",
      url: "/business/deactivate",
      headers: { "content-type": "application/json" },
      payload: { sessionId: opened.sessionId, membershipId: opened.membershipId },
    });
    await app.close();
    assert.equal(again.statusCode, 200);
    assert.deepEqual(again.json(), { outcome: "deactivated" });
    assert.equal(deactivationCount(stored.businessId), 1);
  });

  it("cancels a sandbox subscription after the business is inactive", async () => {
    useSandbox();
    const email = uniqueEmail("live");
    await registerOwner(sample(email, "BUSINESS", "Live Cleaning Pty Ltd"));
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
          items: [{ price: process.env.STRIPE_PRICE_BUSINESS }],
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
      const requested = await deactivateBusiness({
        sessionId: opened.sessionId,
        membershipId: opened.membershipId,
      });
      assert.deepEqual(requested, { outcome: "deactivated" });
      const remote = await stripe.subscriptions.retrieve(created.id);
      assert.equal(remote.status, "canceled");
    } catch (error) {
      if (stripeSubscriptionId !== null) {
        await stripe.subscriptions.cancel(stripeSubscriptionId).catch(() => {});
      }
      throw new Error(safeStripeMessage(error));
    }
    const stored = await subscriptionFor(email);
    assert.equal(stored.id, before.id);
    assert.equal(stored.status === "active" || stored.status === "canceled", true);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd === null, false);
    assert.equal(stored.stripeSubscriptionId, stripeSubscriptionId);
    assert.equal(businessStatus(before.businessId), "INACTIVE");
    assert.equal(subscriptionCount(email), 1);
    assert.equal(deactivationCount(before.businessId), 1);
    assert.equal(cancelCount(before.businessId), 1);
    assert.equal(outboxState(before.businessId).startsWith("PUBLISHED|1|"), true);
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
  return `bus007-${label}-${randomUUID()}@example.test`;
}

function useSandbox() {
  const key = fileValues.STRIPE_SECRET_KEY || "";
  if (!key.startsWith("sk_test_")) {
    throw new Error("Stripe cancellation is not configured.");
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
  const message = error instanceof Error ? error.message : "Stripe cancellation could not be completed.";
  if (message.includes("sk_") || message.includes("rk_") || message.includes("whsec_") || message.includes("sub_")) {
    return "Stripe cancellation could not be completed.";
  }
  return message;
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

function deactivationCount(businessId) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "AuditEvent" WHERE "businessId" = '${businessId}' AND action = 'BUSINESS_DEACTIVATED'`,
    ),
  );
}

function cancelCount(businessId) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "AuditEvent" WHERE "businessId" = '${businessId}' AND action = 'SUBSCRIPTION_CANCEL_REQUESTED'`,
    ),
  );
}

function outboxState(businessId) {
  return adminValue(
    `SELECT status || '|' || "attemptCount" || '|' || coalesce("lastError", '') FROM "OutboxEvent" WHERE "deduplicationKey" = 'sub012-cancel-${businessId.toLowerCase()}'`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'bus007-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg("businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "ProcessedEvent" p
    USING "OutboxEvent" o
    WHERE p."eventId" = o.id
      AND p."handlerName" = 'sub012-cancel'
      AND o."businessId" = ANY(businesses);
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'bus007-%@example.test') THEN
    RAISE EXCEPTION 'bus007 users remain';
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
