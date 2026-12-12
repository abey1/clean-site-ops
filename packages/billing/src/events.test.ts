import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Stripe from "stripe";
import { interpretStripeEvent, verifyStripeEvent } from "./events.js";
import type { PlanCatalog } from "./plans.js";

const catalog: PlanCatalog = {
  BASIC: "price_basic",
  BUSINESS: "price_business",
  PROFESSIONAL: "price_professional",
};

const businessId = "11111111-1111-4111-8111-111111111111";

describe("interpretStripeEvent", () => {
  it("does not activate from Checkout completion", () => {
    const sync = interpretStripeEvent(
      event("checkout.session.completed", {
        id: "cs_test",
        object: "checkout.session",
        mode: "subscription",
        payment_status: "paid",
        customer: "cus_test",
        subscription: "sub_test",
        client_reference_id: businessId,
        metadata: { businessId },
      }),
      catalog,
    );
    assert.equal(sync.action, "sync");
    assert.equal(sync.status, null);
    assert.equal(sync.stripeSubscriptionId, "sub_test");
    assert.equal(sync.businessId, businessId);
  });

  it("activates only from a paid subscription invoice", () => {
    const sync = interpretStripeEvent(
      event("invoice.paid", {
        id: "in_test",
        object: "invoice",
        customer: "cus_test",
        metadata: { businessId },
        parent: {
          subscription_details: { subscription: "sub_test" },
        },
        lines: {
          data: [
            {
              price: { id: "price_business" },
              period: { end: 1_800_000_000 },
            },
          ],
        },
      }),
      catalog,
    );
    assert.equal(sync.status, "active");
    assert.equal(sync.plan, "BUSINESS");
    assert.equal(sync.currentPeriodEnd?.toISOString(), "2027-01-15T08:00:00.000Z");
  });

  it("reads the business from the subscription when the invoice has none", () => {
    const sync = interpretStripeEvent(
      event("invoice.paid", {
        id: "in_hosted",
        object: "invoice",
        customer: "cus_test",
        metadata: {},
        parent: {
          type: "subscription_details",
          subscription_details: {
            subscription: "sub_test",
            metadata: { businessId },
          },
        },
        lines: {
          data: [
            {
              pricing: { price_details: { price: "price_business" } },
              period: { end: 1_800_000_000 },
            },
          ],
        },
      }),
      catalog,
    );
    assert.equal(sync.action, "sync");
    assert.equal(sync.businessId, businessId);
    assert.equal(sync.stripeSubscriptionId, "sub_test");
    assert.equal(sync.status, "active");
    assert.equal(sync.currentPeriodEnd?.toISOString(), "2027-01-15T08:00:00.000Z");
  });

  it("maps a failed payment to past_due and a trial to incomplete", () => {
    const failed = interpretStripeEvent(
      event("invoice.payment_failed", {
        id: "in_failed",
        object: "invoice",
        customer: "cus_test",
        metadata: {},
        parent: { subscription_details: { subscription: "sub_test" } },
        lines: { data: [] },
      }),
      catalog,
    );
    assert.equal(failed.status, "past_due");

    const trial = interpretStripeEvent(
      event("customer.subscription.updated", {
        id: "sub_test",
        object: "subscription",
        customer: "cus_test",
        status: "trialing",
        metadata: { businessId },
        items: { data: [{ price: { id: "price_basic" }, current_period_end: 1_800_000_000 }] },
      }),
      catalog,
    );
    assert.equal(trial.status, "incomplete");
    assert.equal(trial.plan, "BASIC");
  });

  it("rejects a webhook whose signature does not match", () => {
    const stripe = new Stripe("sk_test_billing_package_test_key");
    const payload = JSON.stringify({ id: "evt_test", object: "event" });
    const header = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_test_secret",
    });
    const verified = verifyStripeEvent(
      stripe,
      payload,
      header,
      "whsec_test_secret",
    );
    assert.equal(verified.id, "evt_test");
    assert.throws(() =>
      verifyStripeEvent(stripe, payload, header, "whsec_other_secret"),
    );
  });
});

function event(type: string, object: Record<string, unknown>): Stripe.Event {
  return {
    id: `evt_${type}`,
    object: "event",
    api_version: null,
    created: 1_700_000_000,
    type,
    data: { object },
    livemode: false,
    pending_webhooks: 0,
    request: null,
  } as unknown as Stripe.Event;
}
