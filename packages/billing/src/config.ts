import { BillingConfigError } from "./errors.js";
import {
  assertProductionCatalog,
  planCatalogFromEnv,
  type PlanCatalog,
} from "./plans.js";

export type BillingAppEnvironment = "development" | "production";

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
  appEnv: BillingAppEnvironment = readBillingAppEnvironment(env),
): BillingConfig {
  const plans = planCatalogFromEnv(env);
  const portalConfigurationId = requirePortalConfiguration(
    env["STRIPE_PORTAL_CONFIGURATION_ID"],
  );
  if (appEnv === "production") {
    assertProductionCatalog(plans, portalConfigurationId);
  }
  return {
    secretKey: requireSecretKey(env["STRIPE_SECRET_KEY"], appEnv),
    plans,
    portalConfigurationId,
    webhookSecret: optionalWebhookSecret(env["STRIPE_WEBHOOK_SECRET"]),
  };
}

function readBillingAppEnvironment(env: NodeJS.ProcessEnv): BillingAppEnvironment {
  const raw = env["APP_ENV"]?.trim() ?? "";
  if (raw === "" || raw === "development") {
    return "development";
  }
  if (raw === "production") {
    return "production";
  }
  throw new BillingConfigError("APP_ENV must be development or production.");
}

export function requireWebhookSecret(config: BillingConfig): string {
  if (config.webhookSecret === null) {
    throw new BillingConfigError(
      "STRIPE_WEBHOOK_SECRET is missing. Create the webhook endpoint, then set the signing secret.",
    );
  }
  return config.webhookSecret;
}

function requireSecretKey(
  value: string | undefined,
  appEnv: BillingAppEnvironment,
): string {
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
  const live = /^(?:sk|rk)_live_/.test(value);
  if (appEnv === "development" && live) {
    throw new BillingConfigError(
      "STRIPE_SECRET_KEY must be a test key when APP_ENV is development.",
    );
  }
  if (appEnv === "production" && !live) {
    throw new BillingConfigError(
      "STRIPE_SECRET_KEY must be a live key when APP_ENV is production.",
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
