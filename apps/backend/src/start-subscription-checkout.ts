import { randomUUID } from "node:crypto";
import {
  createBusinessCustomer,
  createStripeClient,
  createSubscriptionCheckout,
  readBillingConfig,
  type CreateBusinessCustomerInput,
  type CreateSubscriptionCheckoutInput,
  type PlanCode,
} from "@cleaning-platform/billing";
import { getPrismaClient, verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { openOwnerBusiness } from "./confirm-subscription-plan.js";

const localCheckoutOrigin = "http://localhost:5173";

export type CheckoutCustomerRequest = CreateBusinessCustomerInput;

export type CheckoutSessionRequest = CreateSubscriptionCheckoutInput;

export type CheckoutClients = {
  createCustomer: (input: CheckoutCustomerRequest) => Promise<string>;
  createCheckout: (input: CheckoutSessionRequest) => Promise<{ url: string }>;
};

export type CheckoutStart =
  | { outcome: "started"; url: string }
  | { error: "session" | "forbidden" | "subscription" };

/**
 * Open hosted Checkout for the owner's confirmed incomplete subscription,
 * or again when that subscription is canceled and already has the same Stripe customer.
 * The return pages do not activate it. A later paid invoice does.
 */
export async function startSubscriptionCheckout(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    now?: Date;
  },
  clients: CheckoutClients = liveCheckoutClients(),
): Promise<CheckoutStart> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  const loaded = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const subscription = await tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { id: true, plan: true, status: true, stripeCustomerId: true },
    });
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { legalName: true, tradingName: true },
    });
    return { subscription, business };
  });
  const subscription = loaded.subscription;
  const business = loaded.business;
  if (subscription === null || business === null || !isStoredPlan(subscription.plan)) {
    return { error: "subscription" };
  }
  if (subscription.status === "canceled") {
    if (subscription.stripeCustomerId === null || !subscription.stripeCustomerId.startsWith("cus_")) {
      return { error: "subscription" };
    }
  } else if (subscription.status !== "incomplete") {
    return { error: "subscription" };
  }
  const owner = await getPrismaClient("app_api").user.findUnique({
    where: { id: opened.userId },
    select: { email: true },
  });
  if (owner === null) {
    return { error: "session" };
  }
  const plan: PlanCode = subscription.plan;
  const customerId = await customerForBusiness(opened.businessId, subscription.stripeCustomerId, {
    businessName: displayName(business.legalName, business.tradingName),
    ownerEmail: owner.email,
    createCustomer: clients.createCustomer,
  });
  if (customerId === null) {
    return { error: "subscription" };
  }
  const origin = checkoutReturnOrigin();
  const session = await clients.createCheckout({
    customerId,
    plan,
    businessId: opened.businessId,
    successUrl: `${origin}/checkout/success`,
    cancelUrl: `${origin}/checkout/cancel`,
    idempotencyKey: `checkout-${randomUUID()}`,
  });
  if (!session.url.startsWith("https://checkout.stripe.com/")) {
    throw new Error("Stripe did not return a Checkout URL.");
  }
  return { outcome: "started", url: session.url };
}

async function customerForBusiness(
  businessId: string,
  storedCustomerId: string | null,
  input: {
    businessName: string;
    ownerEmail: string;
    createCustomer: CheckoutClients["createCustomer"];
  },
): Promise<string | null> {
  if (storedCustomerId !== null) {
    return storedCustomerId;
  }
  const created = await input.createCustomer({
    businessId,
    businessName: input.businessName,
    ownerEmail: input.ownerEmail,
    idempotencyKey: `customer-${businessId}`,
  });
  if (!created.startsWith("cus_")) {
    throw new Error("Stripe did not return a customer id.");
  }
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const current = await tx.subscription.findUnique({
      where: { businessId },
      select: { id: true, status: true, stripeCustomerId: true },
    });
    if (current === null || current.status !== "incomplete") {
      return null;
    }
    if (current.stripeCustomerId !== null) {
      return current.stripeCustomerId;
    }
    const saved = await tx.subscription.updateMany({
      where: { id: current.id, status: "incomplete", stripeCustomerId: null },
      data: { stripeCustomerId: created },
    });
    if (saved.count === 1) {
      return created;
    }
    const again = await tx.subscription.findUnique({
      where: { id: current.id },
      select: { status: true, stripeCustomerId: true },
    });
    if (again?.status === "incomplete" && again.stripeCustomerId !== null) {
      return again.stripeCustomerId;
    }
    return null;
  });
}

function liveCheckoutClients(): CheckoutClients {
  return {
    async createCustomer(input) {
      const billing = readBillingConfig();
      return createBusinessCustomer(createStripeClient(billing.secretKey), input);
    },
    async createCheckout(input) {
      const billing = readBillingConfig();
      const session = await createSubscriptionCheckout(
        createStripeClient(billing.secretKey),
        billing.plans,
        input,
      );
      return { url: session.url };
    },
  };
}

export function checkoutReturnOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env["APP_PUBLIC_ORIGIN"]?.trim() ?? "";
  const origin = (configured === "" ? localCheckoutOrigin : configured).replace(/\/$/, "");
  if (origin === "http://127.0.0.1:5173") {
    return localCheckoutOrigin;
  }
  return origin;
}

function displayName(legalName: string, tradingName: string | null): string {
  const trading = tradingName?.trim() ?? "";
  return trading === "" ? legalName.trim() : trading;
}

function isStoredPlan(value: string): value is PlanCode {
  return value === "BASIC" || value === "BUSINESS" || value === "PROFESSIONAL";
}
