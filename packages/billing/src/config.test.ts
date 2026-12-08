import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readBillingConfig } from "./config.js";
import { BillingConfigError } from "./errors.js";
import { SANDBOX_PORTAL_CONFIGURATION_ID, SANDBOX_PRICE_IDS } from "./plans.js";

const liveSecret = "rk_live_config_test_key";
const testSecret = "rk_test_config_test_key";

function billingEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    APP_ENV: "development",
    STRIPE_SECRET_KEY: testSecret,
    STRIPE_PRICE_BASIC: "price_basic_example",
    STRIPE_PRICE_BUSINESS: "price_business_example",
    STRIPE_PRICE_PROFESSIONAL: "price_professional_example",
    STRIPE_PORTAL_CONFIGURATION_ID: "bpc_example",
    ...overrides,
  };
}

describe("readBillingConfig", () => {
  it("accepts a test key and sandbox prices in development", () => {
    const config = readBillingConfig(
      billingEnv({
        STRIPE_PRICE_BASIC: SANDBOX_PRICE_IDS.BASIC,
        STRIPE_PRICE_BUSINESS: SANDBOX_PRICE_IDS.BUSINESS,
        STRIPE_PRICE_PROFESSIONAL: SANDBOX_PRICE_IDS.PROFESSIONAL,
        STRIPE_PORTAL_CONFIGURATION_ID: SANDBOX_PORTAL_CONFIGURATION_ID,
      }),
      "development",
    );
    assert.equal(config.plans.BASIC, SANDBOX_PRICE_IDS.BASIC);
    assert.equal(config.webhookSecret, null);
  });

  it("rejects a live key in development without repeating the key", () => {
    assert.throws(
      () => readBillingConfig(billingEnv({ STRIPE_SECRET_KEY: liveSecret }), "development"),
      (error: unknown) => {
        assert.ok(error instanceof BillingConfigError);
        assert.match(error.message, /test key when APP_ENV is development/);
        assert.equal(error.message.includes(liveSecret), false);
        return true;
      },
    );
  });

  it("rejects a test key in production without repeating the key", () => {
    assert.throws(
      () => readBillingConfig(billingEnv({ STRIPE_SECRET_KEY: testSecret }), "production"),
      (error: unknown) => {
        assert.ok(error instanceof BillingConfigError);
        assert.match(error.message, /live key when APP_ENV is production/);
        assert.equal(error.message.includes(testSecret), false);
        return true;
      },
    );
  });

  it("rejects sandbox price ids and the sandbox portal in production", () => {
    assert.throws(
      () =>
        readBillingConfig(
          billingEnv({
            APP_ENV: "production",
            STRIPE_SECRET_KEY: liveSecret,
            STRIPE_PRICE_BASIC: SANDBOX_PRICE_IDS.BASIC,
          }),
          "production",
        ),
      /STRIPE_PRICE_BASIC must not use a sandbox price id/,
    );
    assert.throws(
      () =>
        readBillingConfig(
          billingEnv({
            STRIPE_SECRET_KEY: liveSecret,
            STRIPE_PORTAL_CONFIGURATION_ID: SANDBOX_PORTAL_CONFIGURATION_ID,
          }),
          "production",
        ),
      /sandbox portal/,
    );
  });

  it("accepts a live key and non-sandbox prices in production", () => {
    const config = readBillingConfig(
      billingEnv({ STRIPE_SECRET_KEY: liveSecret }),
      "production",
    );
    assert.equal(config.secretKey, liveSecret);
  });

  it("rejects one price id used for two plans", () => {
    assert.throws(
      () =>
        readBillingConfig(
          billingEnv({
            STRIPE_PRICE_BUSINESS: "price_basic_example",
          }),
        ),
      /different for each plan/,
    );
  });
});
