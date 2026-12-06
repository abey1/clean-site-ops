import { BillingConfigError } from "./errors.js";
import { planCatalogFromEnv, type PlanCatalog } from "./plans.js";

export type BillingConfig = {
  secretKey: string;
  plans: PlanCatalog;
  portalConfigurationId: string;
  webhookSecret: string | null;
};

/**
 * Read server-only Stripe settings.
 * The secret key stays in the environment. This function never returns it in an error.
 */
export function readBillingConfig(
  env: NodeJS.ProcessEnv = process.env,
): BillingConfig {
  return {
    secretKey: requireSecretKey(env["STRIPE_SECRET_KEY"]),
    plans: planCatalogFromEnv(env),
    portalConfigurationId: requirePortalConfiguration(
      env["STRIPE_PORTAL_CONFIGURATION_ID"],
    ),
    webhookSecret: optionalWebhookSecret(env["STRIPE_WEBHOOK_SECRET"]),
  };
}

export function requireWebhookSecret(config: BillingConfig): string {
  if (config.webhookSecret === null) {
    throw new BillingConfigError(
      "STRIPE_WEBHOOK_SECRET is missing. Create the webhook endpoint, then set the signing secret.",
    );
  }
  return config.webhookSecret;
}

function requireSecretKey(value: string | undefined): string {
  if (value === undefined || value.trim() === "") {
    throw new BillingConfigError("STRIPE_SECRET_KEY is missing.");
  }
  if (/\s/.test(value)) {
    throw new BillingConfigError("STRIPE_SECRET_KEY must be a single token.");
  }
  const testOrLive = /^(?:sk|rk)_(?:test|live)_/.test(value);
  if (!testOrLive) {
    throw new BillingConfigError(
      "STRIPE_SECRET_KEY must be a Stripe secret or restricted key.",
    );
  }
  return value;
}

function requirePortalConfiguration(value: string | undefined): string {
  if (value === undefined || value.trim() === "") {
    throw new BillingConfigError("STRIPE_PORTAL_CONFIGURATION_ID is missing.");
  }
  if (!value.startsWith("bpc_") || /\s/.test(value)) {
    throw new BillingConfigError(
      "STRIPE_PORTAL_CONFIGURATION_ID must be a Stripe billing portal configuration id.",
    );
  }
  return value;
}

function optionalWebhookSecret(value: string | undefined): string | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }
  if (!value.startsWith("whsec_") || /\s/.test(value)) {
    throw new BillingConfigError(
      "STRIPE_WEBHOOK_SECRET must be a Stripe webhook signing secret.",
    );
  }
  return value;
}
