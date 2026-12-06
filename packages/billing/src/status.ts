export const LOCAL_SUBSCRIPTION_STATUSES = [
  "incomplete",
  "active",
  "past_due",
  "canceled",
  "unpaid",
] as const;

export type LocalSubscriptionStatus =
  (typeof LOCAL_SUBSCRIPTION_STATUSES)[number];

/**
 * Map a Stripe subscription status onto the five local statuses.
 * Trialing, paused, incomplete_expired, and anything unrecognised stay incomplete.
 * Only the Stripe status `active` becomes local `active`.
 */
export function mapStripeSubscriptionStatus(
  stripeStatus: string,
): LocalSubscriptionStatus {
  switch (stripeStatus) {
    case "active":
    case "past_due":
    case "canceled":
    case "unpaid":
      return stripeStatus;
    default:
      return "incomplete";
  }
}
