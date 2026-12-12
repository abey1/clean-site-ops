import type Stripe from "stripe";
import { requireIdempotencyKey } from "./customers.js";

export type UpgradeStripeSubscriptionInput = {
  subscriptionId: string;
  currentPriceId: string;
  nextPriceId: string;
  idempotencyKey: string;
};

/**
 * Replace the current plan price on one subscription.
 * A subscription that already has the next price is left as it is.
 */
export async function upgradeStripeSubscription(
  stripe: Stripe,
  input: UpgradeStripeSubscriptionInput,
): Promise<void> {
  if (!input.subscriptionId.startsWith("sub_")) {
    throw new Error("subscriptionId must be a Stripe subscription id.");
  }
  if (!input.currentPriceId.startsWith("price_") || !input.nextPriceId.startsWith("price_")) {
    throw new Error("A Stripe price id is required.");
  }
  if (input.currentPriceId === input.nextPriceId) {
    throw new Error("The next price must be different.");
  }
  const subscription = await stripe.subscriptions.retrieve(input.subscriptionId);
  if (subscription.items.data.some((item) => priceIdOf(item) === input.nextPriceId)) {
    return;
  }
  const item = subscription.items.data.find((entry) => priceIdOf(entry) === input.currentPriceId);
  if (item === undefined) {
    throw new Error("The Stripe subscription has no matching plan.");
  }
  const updated = await stripe.subscriptions.update(
    input.subscriptionId,
    {
      items: [{ id: item.id, price: input.nextPriceId }],
      proration_behavior: "create_prorations",
    },
    { idempotencyKey: requireIdempotencyKey(input.idempotencyKey) },
  );
  if (!updated.items.data.some((entry) => priceIdOf(entry) === input.nextPriceId)) {
    throw new Error("Stripe did not change the subscription plan.");
  }
}

function priceIdOf(item: Stripe.SubscriptionItem): string | null {
  const id = item.price.id;
  return id.startsWith("price_") ? id : null;
}
