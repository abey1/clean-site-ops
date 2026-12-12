import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildApp } from "../dist/app.js";
import { publishPlanQuote } from "../dist/plans.js";

const quotes = [
  {
    plan: "BASIC",
    priceId: "price_basic_example",
    productName: "Basic",
    currency: "aud",
    unitAmount: 20000,
    interval: "month",
  },
  {
    plan: "BUSINESS",
    priceId: "price_business_example",
    productName: "Business",
    currency: "aud",
    unitAmount: 59900,
    interval: "month",
  },
  {
    plan: "PROFESSIONAL",
    priceId: "price_professional_example",
    productName: "Professional",
    currency: "aud",
    unitAmount: 105900,
    interval: "month",
  },
];

describe("subscription plans", () => {
  it("returns the three Stripe quotes without the price id", async () => {
    const app = buildApp(async () => {}, async () => quotes);
    const response = await app.inject({ method: "GET", url: "/plans" });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.includes("price_"), false);
    assert.equal(response.body.includes("sk_"), false);
    assert.deepEqual(response.json(), {
      plans: quotes.map(publishPlanQuote),
    });
    await app.close();
  });

  it("returns unavailable when Stripe cannot be read", async () => {
    const secret = "sk_test_secret-value";
    const app = buildApp(async () => {}, async () => {
      throw new Error(secret);
    });
    const response = await app.inject({ method: "GET", url: "/plans" });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.includes("secret-value"), false);
    assert.equal(response.body.includes("sk_test"), false);
    assert.deepEqual(response.json(), { error: "unavailable" });
    await app.close();
  });
});
