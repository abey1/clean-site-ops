import type Stripe from "stripe";
import { requireIdempotencyKey } from "./customers.js";

export type CancelStripeSubscriptionInput = {
  subscriptionId: string;
  idempotencyKey: string;
};

/**
 * Ask Stripe to cancel one subscription immediately.
 * The same idempotency key repeats the same cancellation.
 */
export async function cancelStripeSubscription(
  stripe: Stripe,
  input: CancelStripeSubscriptionInput,
): Promise<void> {
  if (!input.subscriptionId.startsWith("sub_")) {
    throw new Error("subscriptionId must be a Stripe subscription id.");
  }
  const canceled = await stripe.subscriptions.cancel(
    input.subscriptionId,
    {},
    { idempotencyKey: requireIdempotencyKey(input.idempotencyKey) },
  );
  if (canceled.status !== "canceled") {
    throw new Error("Stripe did not cancel the subscription.");
  }
}
