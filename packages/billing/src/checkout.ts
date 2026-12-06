import type Stripe from "stripe";
import { CHECKOUT_INTEGRATION_IDENTIFIER } from "./client.js";
import { requireIdempotencyKey } from "./customers.js";
import { requireBusinessId, requireHttpsUrl } from "./ids.js";
import { priceIdForPlan, type PlanCatalog, type PlanCode } from "./plans.js";

export type CreateSubscriptionCheckoutInput = {
  customerId: string;
  plan: PlanCode;
  businessId: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
};

export type SubscriptionCheckout = {
  sessionId: string;
  url: string;
};

/**
 * Start hosted Checkout for an existing business customer.
 * The success URL does not activate the subscription. A verified webhook does.
 */
export async function createSubscriptionCheckout(
  stripe: Stripe,
  catalog: PlanCatalog,
  input: CreateSubscriptionCheckoutInput,
): Promise<SubscriptionCheckout> {
  const businessId = requireBusinessId(input.businessId);
  if (!input.customerId.startsWith("cus_")) {
    throw new Error("customerId must be a Stripe customer id.");
  }
  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      ui_mode: "hosted_page",
      origin_context: "web",
      customer: input.customerId,
      client_reference_id: businessId,
      line_items: [
        { price: priceIdForPlan(catalog, input.plan), quantity: 1 },
      ],
      success_url: requireHttpsUrl(input.successUrl, "successUrl"),
      cancel_url: requireHttpsUrl(input.cancelUrl, "cancelUrl"),
      integration_identifier: CHECKOUT_INTEGRATION_IDENTIFIER,
      automatic_tax: { enabled: true },
      billing_address_collection: "required",
      customer_update: { address: "auto", name: "auto" },
      tax_id_collection: { enabled: true, required: "never" },
      metadata: { businessId },
      subscription_data: {
        billing_mode: { type: "flexible" },
        description: "Cleaning operations subscription",
        metadata: { businessId },
      },
    },
    { idempotencyKey: requireIdempotencyKey(input.idempotencyKey) },
  );
  if (session.url === null) {
    throw new Error("Stripe did not return a Checkout URL.");
  }
  return { sessionId: session.id, url: session.url };
}
