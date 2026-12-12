import { randomUUID } from "node:crypto";
import {
  createOwnerPortalSession,
  createStripeClient,
  readBillingConfig,
} from "@cleaning-platform/billing";
import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { openOwnerBusiness } from "./confirm-subscription-plan.js";
import { checkoutReturnOrigin } from "./start-subscription-checkout.js";

export type PortalRequest = {
  customerId: string;
  returnUrl: string;
  idempotencyKey: string;
};

export type PortalStart =
  | { outcome: "started"; url: string }
  | { error: "session" | "forbidden" | "subscription" };

/**
 * Open the Stripe Customer Portal for the signed-in owner.
 * The stored customer is reused. Card data is not written here.
 */
export async function startBillingPortal(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    now?: Date;
  },
  openPortal: (input: PortalRequest) => Promise<string> = livePortalClient(),
): Promise<PortalStart> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  const subscription = await withBusinessContext(verifiedBusinessId(opened.businessId), (tx) =>
    tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { stripeCustomerId: true },
    }),
  );
  const customerId = subscription?.stripeCustomerId ?? null;
  if (customerId === null || !customerId.startsWith("cus_")) {
    return { error: "subscription" };
  }
  const url = await openPortal({
    customerId,
    returnUrl: `${checkoutReturnOrigin()}/billing/return`,
    idempotencyKey: `portal-${randomUUID()}`,
  });
  if (!url.startsWith("https://billing.stripe.com/")) {
    throw new Error("Stripe did not return a billing portal URL.");
  }
  return { outcome: "started", url };
}

function livePortalClient(): (input: PortalRequest) => Promise<string> {
  return async (input) => {
    const billing = readBillingConfig();
    return createOwnerPortalSession(createStripeClient(billing.secretKey), {
      customerId: input.customerId,
      portalConfigurationId: billing.portalConfigurationId,
      returnUrl: input.returnUrl,
      idempotencyKey: input.idempotencyKey,
    });
  };
}
