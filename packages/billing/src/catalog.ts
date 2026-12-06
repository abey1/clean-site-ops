import type Stripe from "stripe";
import { PLAN_CODES, type PlanCatalog, type PlanCode } from "./plans.js";

export type SubscriptionPlanQuote = {
  plan: PlanCode;
  priceId: string;
  productName: string;
  currency: string;
  unitAmount: number;
  interval: string;
};

/** Read the three plan amounts from Stripe. Do not keep a second price list in PostgreSQL. */
export async function listSubscriptionPlans(
  stripe: Stripe,
  catalog: PlanCatalog,
): Promise<SubscriptionPlanQuote[]> {
  const quotes: SubscriptionPlanQuote[] = [];
  for (const plan of PLAN_CODES) {
    const price = await stripe.prices.retrieve(catalog[plan], {
      expand: ["product"],
    });
    const product = price.product;
    const productName =
      typeof product === "object" && product !== null && "name" in product
        ? product.name
        : plan;
    if (price.unit_amount === null || price.recurring === null) {
      throw new Error(`Stripe price for ${plan} is not a recurring amount.`);
    }
    quotes.push({
      plan,
      priceId: price.id,
      productName,
      currency: price.currency,
      unitAmount: price.unit_amount,
      interval: price.recurring.interval,
    });
  }
  return quotes;
}
