import { BillingConfigError } from "./errors.js";

export const PLAN_CODES = ["BASIC", "BUSINESS", "PROFESSIONAL"] as const;

export type PlanCode = (typeof PLAN_CODES)[number];

export type PlanCatalog = Record<PlanCode, string>;

const PRICE_ENV: Record<PlanCode, string> = {
  BASIC: "STRIPE_PRICE_BASIC",
  BUSINESS: "STRIPE_PRICE_BUSINESS",
  PROFESSIONAL: "STRIPE_PRICE_PROFESSIONAL",
};

/** Sandbox price ids. Production must use a different set. */
export const SANDBOX_PRICE_IDS: PlanCatalog = {
  BASIC: "price_1UjWHNCyKJT0q7nx8xrVtfzl",
  BUSINESS: "price_1UjWHOCyKJT0q7nxRDRrfQzq",
  PROFESSIONAL: "price_1UjWHQCyKJT0q7nxwxRebVkc",
};

export const SANDBOX_PORTAL_CONFIGURATION_ID = "bpc_1UjWINCyKJT0q7nxFkDV6QL3";

const SANDBOX_PRICE_ID_LIST: readonly string[] = Object.values(SANDBOX_PRICE_IDS);

export function isPlanCode(value: string): value is PlanCode {
  return (PLAN_CODES as readonly string[]).includes(value);
}

const PLAN_RANK: Record<PlanCode, number> = {
  BASIC: 0,
  BUSINESS: 1,
  PROFESSIONAL: 2,
};

/** True when the next plan is strictly above the stored plan. */
export function isHigherPlan(current: PlanCode, next: PlanCode): boolean {
  return PLAN_RANK[next] > PLAN_RANK[current];
}

export function planCatalogFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): PlanCatalog {
  const catalog = {} as PlanCatalog;
  const seen = new Set<string>();
  for (const plan of PLAN_CODES) {
    const envName = PRICE_ENV[plan];
    const priceId = requirePriceId(env[envName], envName);
    if (seen.has(priceId)) {
      throw new BillingConfigError("Stripe price ids must be different for each plan.");
    }
    seen.add(priceId);
    catalog[plan] = priceId;
  }
  return catalog;
}

/** Production must not keep the sandbox prices or the sandbox portal. */
export function assertProductionCatalog(
  catalog: PlanCatalog,
  portalConfigurationId: string,
): void {
  for (const plan of PLAN_CODES) {
    if (SANDBOX_PRICE_ID_LIST.includes(catalog[plan])) {
      throw new BillingConfigError(
        `${PRICE_ENV[plan]} must not use a sandbox price id when APP_ENV is production.`,
      );
    }
  }
  if (portalConfigurationId === SANDBOX_PORTAL_CONFIGURATION_ID) {
    throw new BillingConfigError(
      "STRIPE_PORTAL_CONFIGURATION_ID must not use the sandbox portal when APP_ENV is production.",
    );
  }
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
