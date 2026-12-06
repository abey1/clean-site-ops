import type Stripe from "stripe";
import { requireIdempotencyKey } from "./customers.js";
import { requireHttpsUrl } from "./ids.js";

export type CreateOwnerPortalInput = {
  customerId: string;
  portalConfigurationId: string;
  returnUrl: string;
  idempotencyKey: string;
};

/**
 * Open the Customer Portal for one business customer.
 * The caller must already have confirmed that the signed-in user owns that business.
 */
export async function createOwnerPortalSession(
  stripe: Stripe,
  input: CreateOwnerPortalInput,
): Promise<string> {
  if (!input.customerId.startsWith("cus_")) {
    throw new Error("customerId must be a Stripe customer id.");
  }
  if (!input.portalConfigurationId.startsWith("bpc_")) {
    throw new Error("portalConfigurationId must be a portal configuration id.");
  }
  const session = await stripe.billingPortal.sessions.create(
    {
      customer: input.customerId,
      configuration: input.portalConfigurationId,
      return_url: requireHttpsUrl(input.returnUrl, "returnUrl"),
    },
    { idempotencyKey: requireIdempotencyKey(input.idempotencyKey) },
  );
  return session.url;
}
