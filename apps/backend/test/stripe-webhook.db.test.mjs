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
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_BASIC",
  "STRIPE_PRICE_BUSINESS",
  "STRIPE_PRICE_PROFESSIONAL",
  "STRIPE_PORTAL_CONFIGURATION_ID",
  "STRIPE_WEBHOOK_SECRET",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));
const webhookSecret = "whsec_sub004_local_secret";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
process.env.APP_ENV = "development";
process.env.STRIPE_SECRET_KEY = "sk_test_sub004_local";
process.env.STRIPE_PRICE_BASIC = "price_sub004_basic";
process.env.STRIPE_PRICE_BUSINESS = "price_sub004_business";
process.env.STRIPE_PRICE_PROFESSIONAL = "price_sub004_professional";
process.env.STRIPE_PORTAL_CONFIGURATION_ID = "bpc_sub004_local";
process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
delete process.env.DATABASE_URL;

const { createStripeClient } = await import("@cleaning-platform/billing");
const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { processedEventIdForBusinessOrder } = await import("../dist/stripe-webhook.js");

const prisma = getPrismaClient("app_api");
const stripe = createStripeClient("sk_test_sub004_local");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: {
      OR: [
        { email: { startsWith: "sub004-", mode: "insensitive" } },
        { email: { startsWith: "sub005-", mode: "insensitive" } },
        { email: { startsWith: "sub016-", mode: "insensitive" } },
        { email: { startsWith: "sub010-", mode: "insensitive" } },
        { email: { startsWith: "sub011-", mode: "insensitive" } },
      ],
    },
  });
  const processed = Number(
    adminValue(
      `SELECT count(*) FROM "ProcessedEvent" WHERE "handlerName" IN ('sub004-stripe', 'sub016-order')`,
    ),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
  assert.equal(processed, 0);
});

describe("stripe subscription webhook", { concurrency: 1, timeout: 60000 }, () => {
  it("updates one subscription and activates a paid invoice", async () => {
    const processedBefore = processedCount();
    const owner = await registerOwner(sample(uniqueEmail("owner"), "BUSINESS"));
    const other = await registerOwner(sample(uniqueEmail("other"), "BASIC"));
    assert.equal(owner.outcome, "registered");
    assert.equal(other.outcome, "registered");
    const first = await subscriptionFor("owner");
    const second = await subscriptionFor("other");
    const app = buildApp(async () => {});

    const activated = await postEvent(app, subscriptionEvent("evt_sub004_active", first.businessId, {
      status: "active",
      customer: "cus_sub004_owner",
      subscriptionId: "sub_sub004_owner",
    }));
    assert.equal(activated.statusCode, 200);
    assert.deepEqual(activated.json(), { outcome: "updated" });
    let stored = await subscriptionFor("owner");
    assert.equal(stored.id, first.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, "cus_sub004_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub004_owner");
    assert.equal(stored.currentPeriodEnd, null);
    assert.equal(subscriptionCount("owner"), 1);

    const replay = await postEvent(app, subscriptionEvent("evt_sub004_active", first.businessId, {
      status: "canceled",
      customer: "cus_sub004_other",
      subscriptionId: "sub_sub004_other",
    }));
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), { outcome: "already-processed" });
    stored = await subscriptionFor("owner");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, "cus_sub004_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub004_owner");

    await withBusinessContext(verifiedBusinessId(first.businessId), (tx) =>
      tx.subscription.update({ where: { id: stored.id }, data: { status: "past_due" } }),
    );
    const paused = await postEvent(app, subscriptionEvent("evt_sub004_paused", first.businessId, {
      status: "paused",
      customer: "cus_sub004_owner",
      subscriptionId: "sub_sub004_owner",
    }));
    assert.equal(paused.statusCode, 200);
    assert.deepEqual(paused.json(), { outcome: "updated" });
    stored = await subscriptionFor("owner");
    assert.equal(stored.status, "incomplete");
    assert.notEqual(stored.status, "active");

    const paid = await postEvent(
      app,
      invoiceEvent("evt_sub004_paid", first.businessId, "cus_sub004_owner", "sub_sub004_owner"),
    );
    assert.equal(paid.statusCode, 200);
    assert.deepEqual(paid.json(), { outcome: "updated" });
    stored = await subscriptionFor("owner");
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeSubscriptionId, "sub_sub004_owner");
    assert.equal(subscriptionCount("owner"), 1);

    const moved = await postEvent(app, subscriptionEvent("evt_sub004_moved", second.businessId, {
      status: "trialing",
      customer: "cus_sub004_second",
      subscriptionId: "sub_sub004_second",
      priceId: "price_sub004_basic",
    }));
    assert.equal(moved.statusCode, 200);
    assert.deepEqual(moved.json(), { outcome: "updated" });
    const otherStored = await subscriptionFor("other");
    assert.equal(otherStored.stripeCustomerId, "cus_sub004_second");
    assert.equal(otherStored.status, "incomplete");
    stored = await subscriptionFor("owner");
    assert.equal(stored.stripeCustomerId, "cus_sub004_owner");

    const missing = await postEvent(app, subscriptionEvent("evt_sub004_missing", randomUUID(), {
      status: "active",
      customer: "cus_sub004_missing",
      subscriptionId: "sub_sub004_missing",
    }));
    assert.equal(missing.statusCode, 200);
    assert.deepEqual(missing.json(), { outcome: "ignored" });
    assert.equal(subscriptionCount("owner"), 1);
    assert.equal(subscriptionCount("other"), 1);
    assert.equal(processedCount(), processedBefore + 4);
    await app.close();
  });

  it("holds an older event and does not activate it", async () => {
    const owner = await registerOwner(sample(uniqueEmail("order", "sub016"), "BUSINESS"));
    assert.equal(owner.outcome, "registered");
    const first = await subscriptionFor("order", "sub016");
    const app = buildApp(async () => {});
    const processedBefore = processedCount();

    const newer = await postEvent(app, subscriptionEvent("evt_sub016_newer", first.businessId, {
      status: "past_due",
      customer: "not-a-customer",
      subscriptionId: "sub_sub016_newer",
      created: 1_700_000_200,
    }));
    assert.equal(newer.statusCode, 200);
    assert.deepEqual(newer.json(), { outcome: "updated" });
    let stored = await subscriptionFor("order", "sub016");
    assert.equal(stored.id, first.id);
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.status, "past_due");
    assert.notEqual(stored.status, "active");
    assert.equal(stored.stripeCustomerId, null);
    assert.equal(stored.stripeSubscriptionId, "sub_sub016_newer");
    assert.equal(stored.currentPeriodEnd, null);
    assert.equal(subscriptionCount("order", "sub016"), 1);

    const older = await postEvent(app, subscriptionEvent("evt_sub016_older", first.businessId, {
      status: "paused",
      customer: "cus_sub016_older",
      subscriptionId: "sub_sub016_older",
      created: 1_700_000_100,
    }));
    assert.equal(older.statusCode, 200);
    assert.deepEqual(older.json(), { outcome: "updated" });
    stored = await subscriptionFor("order", "sub016");
    assert.equal(stored.status, "past_due");
    assert.notEqual(stored.status, "active");
    assert.equal(stored.stripeCustomerId, "cus_sub016_older");
    assert.equal(stored.stripeSubscriptionId, "sub_sub016_newer");

    const replay = await postEvent(app, subscriptionEvent("evt_sub016_older", first.businessId, {
      status: "canceled",
      customer: "cus_sub016_replay",
      subscriptionId: "sub_sub016_replay",
      created: 1_700_000_100,
    }));
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), { outcome: "already-processed" });
    stored = await subscriptionFor("order", "sub016");
    assert.equal(stored.stripeCustomerId, "cus_sub016_older");
    assert.equal(stored.stripeSubscriptionId, "sub_sub016_newer");
    assert.equal(stored.status, "past_due");

    const sameSecond = await postEvent(app, subscriptionEvent("evt_sub016_same", first.businessId, {
      status: "canceled",
      customer: "cus_sub016_same",
      subscriptionId: "sub_sub016_same",
      created: 1_700_000_200,
    }));
    assert.equal(sameSecond.statusCode, 200);
    assert.deepEqual(sameSecond.json(), { outcome: "updated" });
    stored = await subscriptionFor("order", "sub016");
    assert.equal(stored.status, "canceled");
    assert.equal(stored.stripeCustomerId, "cus_sub016_same");
    assert.equal(stored.stripeSubscriptionId, "sub_sub016_same");

    const late = await postEvent(app, subscriptionEvent("evt_sub016_late", first.businessId, {
      status: "active",
      customer: "cus_sub016_late",
      subscriptionId: "sub_sub016_late",
      created: 1_700_000_150,
    }));
    assert.equal(late.statusCode, 200);
    assert.deepEqual(late.json(), { outcome: "ignored" });
    stored = await subscriptionFor("order", "sub016");
    assert.equal(stored.status, "canceled");
    assert.notEqual(stored.status, "active");
    assert.equal(stored.stripeCustomerId, "cus_sub016_same");
    assert.equal(stored.stripeSubscriptionId, "sub_sub016_same");
    assert.equal(stored.currentPeriodEnd, null);
    assert.equal(subscriptionCount("order", "sub016"), 1);
    assert.equal(userCount("sub016"), 1);
    assert.equal(processedCount(), processedBefore + 4);
    assert.equal(orderSeconds(first.businessId), "1700000200");

    const repeatedLate = await postEvent(app, subscriptionEvent("evt_sub016_late", first.businessId, {
      status: "unpaid",
      customer: "cus_sub016_late_again",
      subscriptionId: "sub_sub016_late_again",
      created: 1_700_000_150,
    }));
    assert.equal(repeatedLate.statusCode, 200);
    assert.deepEqual(repeatedLate.json(), { outcome: "already-processed" });
    stored = await subscriptionFor("order", "sub016");
    assert.equal(stored.status, "canceled");
    assert.equal(stored.stripeCustomerId, "cus_sub016_same");
    await app.close();
  });

  it("activates only when the paid invoice names the subscription and period", async () => {
    const email = uniqueEmail("paid", "sub005");
    const owner = await registerOwner(sample(email, "BUSINESS"));
    const other = await registerOwner(sample(uniqueEmail("other", "sub005"), "BASIC"));
    assert.equal(owner.outcome, "registered");
    assert.equal(other.outcome, "registered");
    const first = await subscriptionFor("paid", "sub005");
    const app = buildApp(async () => {});
    const processedBefore = processedCount();

    const subscriptionActive = await postEvent(app, subscriptionEvent("evt_sub005_sub", first.businessId, {
      status: "active",
      customer: "cus_sub005_owner",
      subscriptionId: "sub_sub005_owner",
      created: 1_700_000_100,
    }));
    assert.equal(subscriptionActive.statusCode, 200);
    assert.deepEqual(subscriptionActive.json(), { outcome: "updated" });
    let stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, null);
    assert.equal(stored.stripeCustomerId, "cus_sub005_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub005_owner");

    const checkout = await postEvent(app, checkoutEvent("evt_sub005_checkout", first.businessId, 1_700_000_150));
    assert.equal(checkout.statusCode, 200);
    assert.deepEqual(checkout.json(), { outcome: "updated" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.currentPeriodEnd, null);

    const unpaidPeriod = await postEvent(app, invoiceEvent(
      "evt_sub005_no_period",
      first.businessId,
      "cus_sub005_owner",
      "sub_sub005_owner",
      { created: 1_700_000_180, periodEnd: null },
    ));
    assert.equal(unpaidPeriod.statusCode, 200);
    assert.deepEqual(unpaidPeriod.json(), { outcome: "updated" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.currentPeriodEnd, null);

    const missingSubscription = await postEvent(app, invoiceEvent(
      "evt_sub005_no_sub",
      first.businessId,
      "cus_sub005_owner",
      "sub_sub005_owner",
      { created: 1_700_000_190, omitSubscription: true },
    ));
    assert.equal(missingSubscription.statusCode, 200);
    assert.deepEqual(missingSubscription.json(), { outcome: "ignored" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "incomplete");

    const paid = await postEvent(app, invoiceEvent(
      "evt_sub005_paid",
      first.businessId,
      "cus_sub005_owner",
      "sub_sub005_owner",
      { created: 1_700_000_200 },
    ));
    assert.equal(paid.statusCode, 200);
    assert.deepEqual(paid.json(), { outcome: "updated" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.id, first.id);
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeCustomerId, "cus_sub005_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub005_owner");
    assert.equal(subscriptionCount("paid", "sub005"), 1);
    assert.equal(userCount("sub005"), 2);
    const open = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email, password },
    });
    assert.equal(open.statusCode, 200);
    assert.equal(open.json().access, "operations");

    const replay = await postEvent(app, invoiceEvent(
      "evt_sub005_paid",
      first.businessId,
      "cus_sub005_other",
      "sub_sub005_other",
      { created: 1_700_000_200, periodEnd: 1_900_000_000 },
    ));
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), { outcome: "already-processed" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeCustomerId, "cus_sub005_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub005_owner");

    const older = await postEvent(app, invoiceEvent(
      "evt_sub005_older",
      first.businessId,
      "cus_sub005_older",
      "sub_sub005_older",
      { created: 1_700_000_050, periodEnd: 1_900_000_000 },
    ));
    assert.equal(older.statusCode, 200);
    assert.deepEqual(older.json(), { outcome: "ignored" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeSubscriptionId, "sub_sub005_owner");

    const failed = await postEvent(app, invoiceEvent(
      "evt_sub005_failed",
      first.businessId,
      "cus_sub005_owner",
      "sub_sub005_owner",
      { created: 1_700_000_250, type: "invoice.payment_failed", periodEnd: 1_900_000_000 },
    ));
    assert.equal(failed.statusCode, 200);
    assert.deepEqual(failed.json(), { outcome: "updated" });
    stored = await subscriptionFor("paid", "sub005");
    assert.equal(stored.status, "past_due");
    assert.notEqual(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(subscriptionCount("paid", "sub005"), 1);
    const limited = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email, password },
    });
    assert.equal(limited.statusCode, 200);
    assert.equal(limited.json().access, "owner-limited");

    const otherStored = await subscriptionFor("other", "sub005");
    assert.equal(otherStored.status, "incomplete");
    assert.equal(otherStored.stripeCustomerId, null);
    assert.equal(otherStored.currentPeriodEnd, null);
    assert.equal(subscriptionCount("other", "sub005"), 1);
    assert.equal(processedCount(), processedBefore + 6);
    assert.equal(orderSeconds(first.businessId), "1700000250");
    await app.close();
  });

  it("activates an incomplete subscription from the hosted paid invoice", async () => {
    const owner = await registerOwner(sample(uniqueEmail("hosted", "sub005"), "BASIC"));
    assert.equal(owner.outcome, "registered");
    const first = await subscriptionFor("hosted", "sub005");
    const app = buildApp(async () => {});
    const checkout = await postEvent(app, signed(
      "evt_sub005_hosted_checkout",
      "checkout.session.completed",
      {
        id: "cs_sub005_hosted",
        object: "checkout.session",
        mode: "subscription",
        payment_status: "paid",
        customer: "cus_sub005_hosted",
        subscription: "sub_sub005_hosted",
        metadata: { businessId: first.businessId },
      },
      1_700_000_300,
    ));
    assert.equal(checkout.statusCode, 200);
    assert.deepEqual(checkout.json(), { outcome: "updated" });

    const paid = await postEvent(app, hostedInvoice(
      "evt_sub005_hosted_invoice",
      first.businessId,
      1_700_000_250,
      1_800_000_000,
    ));
    assert.equal(paid.statusCode, 200);
    assert.deepEqual(paid.json(), { outcome: "updated" });
    let stored = await subscriptionFor("hosted", "sub005");
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BASIC");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeCustomerId, "cus_sub005_hosted");
    assert.equal(stored.stripeSubscriptionId, "sub_sub005_hosted");

    const older = await postEvent(app, hostedInvoice(
      "evt_sub005_hosted_older",
      first.businessId,
      1_700_000_100,
      1_900_000_000,
    ));
    assert.equal(older.statusCode, 200);
    assert.deepEqual(older.json(), { outcome: "ignored" });
    stored = await subscriptionFor("hosted", "sub005");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    await app.close();
  });

  it("refreshes the period and can return the status to active", async () => {
    const email = uniqueEmail("renew", "sub010");
    const owner = await registerOwner(sample(email, "BUSINESS"));
    const other = await registerOwner(sample(uniqueEmail("other", "sub010"), "BASIC"));
    assert.equal(owner.outcome, "registered");
    assert.equal(other.outcome, "registered");
    const first = await subscriptionFor("renew", "sub010");
    const app = buildApp(async () => {});
    const processedBefore = processedCount();

    const opened = await postEvent(app, invoiceEvent(
      "evt_sub010_open",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_100 },
    ));
    assert.equal(opened.statusCode, 200);
    assert.deepEqual(opened.json(), { outcome: "updated" });
    let stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");

    const renewed = await postEvent(app, invoiceEvent(
      "evt_sub010_renew",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_200, periodEnd: 1_900_000_000 },
    ));
    assert.equal(renewed.statusCode, 200);
    assert.deepEqual(renewed.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.id, first.id);
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    assert.equal(stored.stripeCustomerId, "cus_sub010_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub010_owner");

    const replay = await postEvent(app, invoiceEvent(
      "evt_sub010_renew",
      first.businessId,
      "cus_sub010_other",
      "sub_sub010_other",
      { created: 1_700_000_200, periodEnd: 2_000_000_000 },
    ));
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), { outcome: "already-processed" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    assert.equal(stored.stripeCustomerId, "cus_sub010_owner");

    const failed = await postEvent(app, invoiceEvent(
      "evt_sub010_failed",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_250, type: "invoice.payment_failed" },
    ));
    assert.equal(failed.statusCode, 200);
    assert.deepEqual(failed.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "past_due");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    let access = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email, password },
    });
    assert.equal(access.statusCode, 200);
    assert.equal(access.json().access, "owner-limited");

    const missingPeriod = await postEvent(app, invoiceEvent(
      "evt_sub010_no_period",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_260, periodEnd: null },
    ));
    assert.equal(missingPeriod.statusCode, 200);
    assert.deepEqual(missingPeriod.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "past_due");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    assert.equal(stored.stripeCustomerId, "cus_sub010_owner");
    assert.equal(stored.stripeSubscriptionId, "sub_sub010_owner");

    const missingSubscription = await postEvent(app, invoiceEvent(
      "evt_sub010_no_sub",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_270, omitSubscription: true },
    ));
    assert.equal(missingSubscription.statusCode, 200);
    assert.deepEqual(missingSubscription.json(), { outcome: "ignored" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "past_due");

    const restored = await postEvent(app, invoiceEvent(
      "evt_sub010_restore",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_300, periodEnd: 2_000_000_000 },
    ));
    assert.equal(restored.statusCode, 200);
    assert.deepEqual(restored.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "2000000000");
    access = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email, password },
    });
    assert.equal(access.statusCode, 200);
    assert.equal(access.json().access, "operations");

    const unpaid = await postEvent(app, subscriptionEvent(
      "evt_sub010_unpaid",
      first.businessId,
      {
        status: "unpaid",
        customer: "cus_sub010_owner",
        subscriptionId: "sub_sub010_owner",
        created: 1_700_000_350,
      },
    ));
    assert.equal(unpaid.statusCode, 200);
    assert.deepEqual(unpaid.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "unpaid");
    assert.equal(stored.currentPeriodEnd, "2000000000");

    const paidAgain = await postEvent(app, invoiceEvent(
      "evt_sub010_paid_again",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_400, periodEnd: 2_100_000_000 },
    ));
    assert.equal(paidAgain.statusCode, 200);
    assert.deepEqual(paidAgain.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "2100000000");
    access = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email, password },
    });
    assert.equal(access.statusCode, 200);
    assert.equal(access.json().access, "operations");

    const canceled = await postEvent(app, subscriptionEvent(
      "evt_sub010_canceled",
      first.businessId,
      {
        status: "canceled",
        customer: "cus_sub010_owner",
        subscriptionId: "sub_sub010_owner",
        created: 1_700_000_450,
      },
    ));
    assert.equal(canceled.statusCode, 200);
    assert.deepEqual(canceled.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "canceled");
    assert.equal(stored.currentPeriodEnd, "2100000000");

    const afterCancel = await postEvent(app, invoiceEvent(
      "evt_sub010_after_cancel",
      first.businessId,
      "cus_sub010_owner",
      "sub_sub010_owner",
      { created: 1_700_000_500, periodEnd: 2_200_000_000 },
    ));
    assert.equal(afterCancel.statusCode, 200);
    assert.deepEqual(afterCancel.json(), { outcome: "updated" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "canceled");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "2100000000");
    access = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email, password },
    });
    assert.equal(access.statusCode, 200);
    assert.equal(access.json().access, "owner-limited");

    const older = await postEvent(app, invoiceEvent(
      "evt_sub010_older",
      first.businessId,
      "cus_sub010_older",
      "sub_sub010_older",
      { created: 1_700_000_050, periodEnd: 2_300_000_000 },
    ));
    assert.equal(older.statusCode, 200);
    assert.deepEqual(older.json(), { outcome: "ignored" });
    stored = await subscriptionFor("renew", "sub010");
    assert.equal(stored.status, "canceled");
    assert.equal(stored.currentPeriodEnd, "2100000000");
    assert.equal(stored.stripeSubscriptionId, "sub_sub010_owner");
    assert.equal(subscriptionCount("renew", "sub010"), 1);
    assert.equal(userCount("sub010"), 2);

    const otherStored = await subscriptionFor("other", "sub010");
    assert.equal(otherStored.status, "incomplete");
    assert.equal(otherStored.plan, "BASIC");
    assert.equal(otherStored.currentPeriodEnd, null);
    assert.equal(otherStored.stripeCustomerId, null);
    assert.equal(subscriptionCount("other", "sub010"), 1);
    assert.equal(processedCount(), processedBefore + 10);
    assert.equal(orderSeconds(first.businessId), "1700000500");
    await app.close();
  });

  it("sets past_due or unpaid and closes operations for employees", async () => {
    const ownerEmail = uniqueEmail("owner", "sub011");
    const owner = await registerOwner({
      ...sample(ownerEmail, "BUSINESS"),
      legalName: "Failed Cleaning Pty Ltd",
    });
    const other = await registerOwner({
      ...sample(uniqueEmail("other", "sub011"), "BASIC"),
      legalName: "Open Cleaning Pty Ltd",
    });
    assert.equal(owner.outcome, "registered");
    assert.equal(other.outcome, "registered");
    const first = await subscriptionFor("owner", "sub011");
    const second = await subscriptionFor("other", "sub011");
    const employeeEmail = uniqueEmail("cleaner", "sub011");
    const employee = await prisma.user.create({
      data: {
        name: "Casey Cleaner",
        email: employeeEmail,
        passwordHash: hashPassword(password),
        accountStatus: "ACTIVE",
      },
      select: { id: true },
    });
    await withBusinessContext(verifiedBusinessId(first.businessId), (tx) =>
      tx.userRole.create({
        data: { userId: employee.id, businessId: first.businessId, role: "CLEANER" },
      }),
    );
    await withBusinessContext(verifiedBusinessId(second.businessId), (tx) =>
      tx.userRole.create({
        data: { userId: employee.id, businessId: second.businessId, role: "CLEANER" },
      }),
    );
    const app = buildApp(async () => {});
    const processedBefore = processedCount();

    const opened = await postEvent(app, invoiceEvent(
      "evt_sub011_open",
      first.businessId,
      "cus_sub011_owner",
      "sub_sub011_owner",
      { created: 1_700_000_100 },
    ));
    assert.equal(opened.statusCode, 200);
    assert.deepEqual(opened.json(), { outcome: "updated" });
    const otherOpened = await postEvent(app, invoiceEvent(
      "evt_sub011_other",
      second.businessId,
      "cus_sub011_other",
      "sub_sub011_other",
      { created: 1_700_000_080, priceId: "price_sub004_basic" },
    ));
    assert.equal(otherOpened.statusCode, 200);
    assert.deepEqual(otherOpened.json(), { outcome: "updated" });

    const beforeFailure = await signIn(app, employeeEmail);
    assert.equal(beforeFailure.outcome, "choose");
    assert.equal(beforeFailure.memberships.length, 2);
    assert.equal(beforeFailure.memberships.every((membership) => membership.selectable), true);

    const failed = await postEvent(app, invoiceEvent(
      "evt_sub011_failed",
      first.businessId,
      "cus_sub011_owner",
      "sub_sub011_owner",
      { created: 1_700_000_200, type: "invoice.payment_failed" },
    ));
    assert.equal(failed.statusCode, 200);
    assert.deepEqual(failed.json(), { outcome: "updated" });
    let stored = await subscriptionFor("owner", "sub011");
    assert.equal(stored.status, "past_due");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    const limited = await signIn(app, ownerEmail);
    assert.equal(limited.outcome, "signed-in");
    assert.equal(limited.access, "owner-limited");
    const billing = await app.inject({
      method: "GET",
      url: `/subscription?sessionId=${limited.sessionId}&membershipId=${limited.membershipId}`,
    });
    assert.equal(billing.statusCode, 200);
    assert.deepEqual(billing.json(), {
      plan: "BUSINESS",
      status: "past_due",
      currentPeriodEnd: "2027-01-15T08:00:00.000Z",
    });

    const blocked = await signIn(app, employeeEmail);
    assert.equal(blocked.outcome, "choose");
    const closed = blocked.memberships.find((membership) => membership.businessName === "Failed Cleaning Pty Ltd");
    const open = blocked.memberships.find((membership) => membership.businessName === "Open Cleaning Pty Ltd");
    assert.equal(closed.selectable, false);
    assert.equal(closed.notice, "subscription-inactive");
    assert.equal(open.selectable, true);
    assert.equal(open.notice, null);
    const refused = await signIn(app, employeeEmail, closed.id);
    assert.deepEqual(refused, { error: "selection" });
    const entered = await signIn(app, employeeEmail, open.id);
    assert.equal(entered.outcome, "signed-in");
    assert.equal(entered.access, "operations");
    assert.equal(entered.businessName, "Open Cleaning Pty Ltd");

    const replay = await postEvent(app, invoiceEvent(
      "evt_sub011_failed",
      first.businessId,
      "cus_sub011_replay",
      "sub_sub011_replay",
      { created: 1_700_000_200, type: "invoice.payment_failed" },
    ));
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), { outcome: "already-processed" });
    stored = await subscriptionFor("owner", "sub011");
    assert.equal(stored.status, "past_due");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    assert.equal(stored.stripeCustomerId, "cus_sub011_owner");

    const unpaid = await postEvent(app, subscriptionEvent(
      "evt_sub011_unpaid",
      first.businessId,
      {
        status: "unpaid",
        customer: "cus_sub011_owner",
        subscriptionId: "sub_sub011_owner",
        created: 1_700_000_300,
      },
    ));
    assert.equal(unpaid.statusCode, 200);
    assert.deepEqual(unpaid.json(), { outcome: "updated" });
    stored = await subscriptionFor("owner", "sub011");
    assert.equal(stored.status, "unpaid");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1800000000");
    const stillBlocked = await signIn(app, employeeEmail);
    const unpaidChoice = stillBlocked.memberships.find(
      (membership) => membership.businessName === "Failed Cleaning Pty Ltd",
    );
    assert.equal(unpaidChoice.selectable, false);
    assert.equal(unpaidChoice.notice, "subscription-inactive");
    const unpaidBilling = await app.inject({
      method: "GET",
      url: `/subscription?sessionId=${limited.sessionId}&membershipId=${limited.membershipId}`,
    });
    assert.equal(unpaidBilling.statusCode, 200);
    assert.equal(unpaidBilling.json().status, "unpaid");
    assert.equal(unpaidBilling.json().currentPeriodEnd, "2027-01-15T08:00:00.000Z");

    const renewed = await postEvent(app, invoiceEvent(
      "evt_sub011_renew",
      first.businessId,
      "cus_sub011_owner",
      "sub_sub011_owner",
      { created: 1_700_000_400, periodEnd: 1_900_000_000 },
    ));
    assert.equal(renewed.statusCode, 200);
    assert.deepEqual(renewed.json(), { outcome: "updated" });
    stored = await subscriptionFor("owner", "sub011");
    assert.equal(stored.status, "active");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    const restored = await signIn(app, ownerEmail);
    assert.equal(restored.access, "operations");

    const older = await postEvent(app, invoiceEvent(
      "evt_sub011_older",
      first.businessId,
      "cus_sub011_older",
      "sub_sub011_older",
      { created: 1_700_000_150, type: "invoice.payment_failed" },
    ));
    assert.equal(older.statusCode, 200);
    assert.deepEqual(older.json(), { outcome: "ignored" });
    stored = await subscriptionFor("owner", "sub011");
    assert.equal(stored.status, "active");
    assert.equal(stored.plan, "BUSINESS");
    assert.equal(stored.currentPeriodEnd, "1900000000");
    assert.equal(stored.stripeSubscriptionId, "sub_sub011_owner");

    const otherStored = await subscriptionFor("other", "sub011");
    assert.equal(otherStored.status, "active");
    assert.equal(otherStored.plan, "BASIC");
    assert.equal(otherStored.currentPeriodEnd, "1800000000");
    assert.equal(subscriptionCount("owner", "sub011"), 1);
    assert.equal(subscriptionCount("other", "sub011"), 1);
    assert.equal(userCount("sub011"), 3);
    assert.equal(processedCount(), processedBefore + 6);
    assert.equal(orderSeconds(first.businessId), "1700000400");
    await app.close();
  });

  it("rejects a webhook that is not signed", async () => {
    await registerOwner(sample(uniqueEmail("unsigned"), "BASIC"));
    const app = buildApp(async () => {});
    const event = subscriptionEvent("evt_sub004_unsigned", randomUUID(), {
      status: "active",
      customer: "cus_sub004_unsigned",
      subscriptionId: "sub_sub004_unsigned",
    });
    const before = processedCount();
    const rejected = await app.inject({
      method: "POST",
      url: "/stripe/webhook",
      headers: {
        "content-type": "application/json",
        "stripe-signature": "t=1,v1=not-a-signature",
      },
      payload: event.payload,
    });
    assert.equal(rejected.statusCode, 400);
    assert.deepEqual(rejected.json(), { error: "signature" });
    assert.equal(processedCount(), before);

    delete process.env.STRIPE_WEBHOOK_SECRET;
    const unconfigured = await app.inject({
      method: "POST",
      url: "/stripe/webhook",
      headers: {
        "content-type": "application/json",
        "stripe-signature": event.header,
      },
      payload: event.payload,
    });
    process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
    assert.equal(unconfigured.statusCode, 503);
    assert.deepEqual(unconfigured.json(), { error: "unavailable" });

    const signIn = await app.inject({
      method: "POST",
      url: "/sign-in",
      headers: { "content-type": "application/json" },
      payload: { email: "nobody@example.test", password: "nope" },
    });
    assert.equal(signIn.statusCode, 401);
    assert.equal(signIn.json().error, "credentials");
    const stored = await subscriptionFor("unsigned");
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.stripeCustomerId, null);
    assert.equal(stored.stripeSubscriptionId, null);
    await app.close();
  });
});

function subscriptionEvent(eventId, businessId, input) {
  return signed(eventId, "customer.subscription.updated", {
    id: input.subscriptionId,
    object: "subscription",
    customer: input.customer,
    status: input.status,
    metadata: { businessId },
    items: {
      data: [
        {
          price: { id: input.priceId ?? "price_sub004_business" },
          current_period_end: 1_800_000_000,
        },
      ],
    },
  }, input.created);
}

function invoiceEvent(eventId, businessId, customer, subscriptionId, options = {}) {
  const periodEnd = options.periodEnd === undefined ? 1_800_000_000 : options.periodEnd;
  return signed(eventId, options.type ?? "invoice.paid", {
    id: eventId,
    object: "invoice",
    customer,
    metadata: { businessId },
    parent: options.omitSubscription ? {} : { subscription_details: { subscription: subscriptionId } },
    lines: periodEnd === null
      ? { data: [] }
      : {
          data: [
            {
              price: { id: options.priceId ?? "price_sub004_business" },
              period: { end: periodEnd },
            },
          ],
        },
  }, options.created);
}

function hostedInvoice(eventId, businessId, created, periodEnd) {
  return signed(eventId, "invoice.paid", {
    id: eventId,
    object: "invoice",
    customer: "cus_sub005_hosted",
    metadata: {},
    parent: {
      type: "subscription_details",
      subscription_details: {
        subscription: "sub_sub005_hosted",
        metadata: { businessId },
      },
    },
    lines: { data: [{ period: { end: periodEnd } }] },
  }, created);
}

function checkoutEvent(eventId, businessId, created) {
  return signed(eventId, "checkout.session.completed", {
    id: "cs_sub005",
    object: "checkout.session",
    mode: "subscription",
    payment_status: "paid",
    customer: "cus_sub005_owner",
    subscription: "sub_sub005_owner",
    metadata: { businessId },
  }, created);
}

function signed(eventId, type, object, created = Math.floor(Date.now() / 1000)) {
  const payload = JSON.stringify({
    id: eventId,
    object: "event",
    api_version: "2026-11-18.endive",
    created,
    type,
    data: { object },
    livemode: false,
    pending_webhooks: 0,
    request: null,
  });
  return {
    payload,
    header: stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret }),
  };
}

function signIn(app, email, membershipId) {
  return app.inject({
    method: "POST",
    url: "/sign-in",
    headers: { "content-type": "application/json" },
    payload: membershipId === undefined ? { email, password } : { email, password, membershipId },
  }).then((response) => response.json());
}

function postEvent(app, event) {
  return app.inject({
    method: "POST",
    url: "/stripe/webhook",
    headers: {
      "content-type": "application/json",
      "stripe-signature": event.header,
    },
    payload: event.payload,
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

function uniqueEmail(label, prefix = "sub004") {
  return `${prefix}-${label}-${randomUUID()}@example.test`;
}

function subscriptionFor(label, prefix = "sub004") {
  const output = adminValue(
    `SELECT s.id || '|' || s.plan || '|' || s.status || '|' || coalesce(s."stripeCustomerId", '') || '|' || coalesce(s."stripeSubscriptionId", '') || '|' || coalesce(floor(extract(epoch FROM s."currentPeriodEnd"))::bigint::text, '') || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id AND r.role = 'BUSINESS_OWNER' JOIN "User" u ON u.id = r."userId" WHERE u.email ILIKE '${prefix}-${label}-%@example.test'`,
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

function subscriptionCount(label, prefix = "sub004") {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Subscription" s JOIN "UserRole" r ON r."businessId" = s."businessId" AND r.role = 'BUSINESS_OWNER' JOIN "User" u ON u.id = r."userId" WHERE u.email ILIKE '${prefix}-${label}-%@example.test'`,
    ),
  );
}

function userCount(prefix) {
  return Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE '${prefix}-%@example.test'`),
  );
}

function orderSeconds(businessId) {
  const eventId = processedEventIdForBusinessOrder(businessId);
  return adminValue(
    `SELECT floor(extract(epoch FROM "processedAt"))::bigint FROM "ProcessedEvent" WHERE "eventId" = '${eventId}' AND "handlerName" = 'sub016-order'`,
  );
}

function processedCount() {
  return Number(
    adminValue(`SELECT count(*) FROM "ProcessedEvent" WHERE "handlerName" = 'sub004-stripe'`),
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
  DELETE FROM "ProcessedEvent" WHERE "handlerName" IN ('sub004-stripe', 'sub016-order');
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sub004-%@example.test' OR email ILIKE 'sub005-%@example.test' OR email ILIKE 'sub010-%@example.test' OR email ILIKE 'sub011-%@example.test' OR email ILIKE 'sub016-%@example.test';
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'sub004-%@example.test' OR email ILIKE 'sub005-%@example.test' OR email ILIKE 'sub010-%@example.test' OR email ILIKE 'sub011-%@example.test' OR email ILIKE 'sub016-%@example.test') THEN
    RAISE EXCEPTION 'webhook users remain';
  END IF;
  IF EXISTS (SELECT 1 FROM "ProcessedEvent" WHERE "handlerName" IN ('sub004-stripe', 'sub016-order')) THEN
    RAISE EXCEPTION 'webhook processed events remain';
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
