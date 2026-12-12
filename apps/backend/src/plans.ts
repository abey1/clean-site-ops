import {
  createStripeClient,
  listSubscriptionPlans,
  readBillingConfig,
  type PlanCode,
  type SubscriptionPlanQuote,
} from "@cleaning-platform/billing";

export type PublicPlan = {
  plan: PlanCode;
  productName: string;
  currency: string;
  unitAmount: number;
  interval: string;
};

/** The browser can show this quote. The Stripe secret and price id stay on the server. */
export function publishPlanQuote(quote: SubscriptionPlanQuote): PublicPlan {
  return {
    plan: quote.plan,
    productName: quote.productName,
    currency: quote.currency,
    unitAmount: quote.unitAmount,
    interval: quote.interval,
  };
}

/** Read the three configured Stripe prices. There is no local price list. */
export async function listPublishedPlans(): Promise<SubscriptionPlanQuote[]> {
  const billing = readBillingConfig();
  const stripe = createStripeClient(billing.secretKey);
  return listSubscriptionPlans(stripe, billing.plans);
}
