import { BillingConfigError } from "./errors.js";

export const PLAN_CODES = ["BASIC", "BUSINESS", "PROFESSIONAL"] as const;

export type PlanCode = (typeof PLAN_CODES)[number];

export type PlanCatalog = Record<PlanCode, string>;

const PRICE_ENV: Record<PlanCode, string> = {
  BASIC: "STRIPE_PRICE_BASIC",
  BUSINESS: "STRIPE_PRICE_BUSINESS",
  PROFESSIONAL: "STRIPE_PRICE_PROFESSIONAL",
};

export function isPlanCode(value: string): value is PlanCode {
  return (PLAN_CODES as readonly string[]).includes(value);
}

export function planCatalogFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): PlanCatalog {
  const catalog = {} as PlanCatalog;
  for (const plan of PLAN_CODES) {
    const envName = PRICE_ENV[plan];
    catalog[plan] = requirePriceId(env[envName], envName);
  }
  return catalog;
}

export function priceIdForPlan(catalog: PlanCatalog, plan: PlanCode): string {
  return catalog[plan];
}

export function planForPriceId(
  catalog: PlanCatalog,
  priceId: string,
): PlanCode | null {
  for (const plan of PLAN_CODES) {
    if (catalog[plan] === priceId) {
      return plan;
    }
  }
  return null;
}

function requirePriceId(value: string | undefined, name: string): string {
  if (value === undefined || value.trim() === "") {
    throw new BillingConfigError(`${name} is missing.`);
  }
  if (!value.startsWith("price_") || /\s/.test(value)) {
    throw new BillingConfigError(`${name} must be a Stripe price id.`);
  }
  return value;
}
