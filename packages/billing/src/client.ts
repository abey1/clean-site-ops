import Stripe from "stripe";

/**
 * Dashboard label for this Checkout flow.
 * The suffix is eight letters, as required by the current Checkout API.
 */
export const CHECKOUT_INTEGRATION_IDENTIFIER = "hosted_web_kptnqmrz";

/** Stripe Node SDK 23.2.0 pins API version 2026-11-18.endive. */
export function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, {
    apiVersion: "2026-11-18.endive",
  });
}
