import type Stripe from "stripe";
import { businessIdFromMetadata } from "./ids.js";
import { planForPriceId, type PlanCatalog, type PlanCode } from "./plans.js";
import {
  mapStripeSubscriptionStatus,
  type LocalSubscriptionStatus,
} from "./status.js";

export type SubscriptionSyncAction = "sync" | "ignore" | "attention";

/**
 * A webhook reduced to the fields the API may write on Subscription.
 * `status: null` means this event must not change the local status.
 * The success page never produces one of these results.
 */
export type SubscriptionSync = {
  action: SubscriptionSyncAction;
  eventId: string;
  eventType: string;
  occurredAt: Date;
  businessId: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  plan: PlanCode | null;
  status: LocalSubscriptionStatus | null;
  currentPeriodEnd: Date | null;
  attentionReason: string | null;
};

export function verifyStripeEvent(
  stripe: Stripe,
  payload: Buffer | string,
  signature: string,
  webhookSecret: string,
): Stripe.Event {
  return stripe.webhooks.constructEvent(payload, signature, webhookSecret);
}

export function interpretStripeEvent(
  event: Stripe.Event,
  catalog: PlanCatalog,
): SubscriptionSync {
  const base = {
    eventId: event.id,
    eventType: event.type,
    occurredAt: new Date(event.created * 1000),
  };

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return interpretCheckout(base, event.data.object, true);
    case "checkout.session.async_payment_failed":
      return interpretCheckout(base, event.data.object, false);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return interpretSubscription(base, event.data.object, catalog);
    case "invoice.paid":
      return interpretInvoice(base, event.data.object, catalog, "active");
    case "invoice.payment_failed":
      return interpretInvoice(base, event.data.object, catalog, "past_due");
    case "charge.dispute.created":
      return attention(base, "A card payment is disputed.", event.data.object);
    case "charge.refunded":
      return attention(base, "A charge was refunded.", event.data.object);
    case "radar.early_fraud_warning.created":
      return attention(
        base,
        "Stripe Radar reported an early fraud warning.",
        event.data.object,
      );
    default:
      return {
        ...base,
        action: "ignore",
        businessId: null,
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        plan: null,
        status: null,
        currentPeriodEnd: null,
        attentionReason: null,
      };
  }
}

function interpretCheckout(
  base: EventBase,
  session: Stripe.Checkout.Session,
  paid: boolean,
): SubscriptionSync {
  const subscriptionId = idOf(session.subscription, "sub_");
  const businessId =
    businessIdFromMetadata(session.metadata) ??
    businessIdFromMetadata(
      session.client_reference_id === null
        ? null
        : { businessId: session.client_reference_id },
    );
  if (!paid || session.mode !== "subscription" || subscriptionId === null) {
    return empty(base, "ignore");
  }
  return {
    ...base,
    action: "sync",
    businessId,
    stripeCustomerId: idOf(session.customer, "cus_"),
    stripeSubscriptionId: subscriptionId,
    plan: null,
    status: null,
    currentPeriodEnd: null,
    attentionReason: null,
  };
}

function interpretSubscription(
  base: EventBase,
  subscription: Stripe.Subscription,
  catalog: PlanCatalog,
): SubscriptionSync {
  const priceId = firstCatalogPrice(subscription, catalog);
  return {
    ...base,
    action: "sync",
    businessId: businessIdFromMetadata(subscription.metadata),
    stripeCustomerId: idOf(subscription.customer, "cus_"),
    stripeSubscriptionId: subscription.id,
    plan: priceId === null ? null : planForPriceId(catalog, priceId),
    status: mapStripeSubscriptionStatus(subscription.status),
    currentPeriodEnd: periodEnd(subscription),
    attentionReason: null,
  };
}

function interpretInvoice(
  base: EventBase,
  invoice: Stripe.Invoice,
  catalog: PlanCatalog,
  fallbackStatus: LocalSubscriptionStatus,
): SubscriptionSync {
  const subscriptionId = subscriptionIdFromInvoice(invoice);
  if (subscriptionId === null) {
    return empty(base, "ignore");
  }
  const priceId = firstInvoicePrice(invoice, catalog);
  return {
    ...base,
    action: "sync",
    businessId:
      businessIdFromMetadata(invoice.metadata) ??
      businessIdFromSubscriptionDetails(invoice),
    stripeCustomerId: idOf(invoice.customer, "cus_"),
    stripeSubscriptionId: subscriptionId,
    plan: priceId === null ? null : planForPriceId(catalog, priceId),
    status: fallbackStatus,
    currentPeriodEnd: invoicePeriodEnd(invoice),
    attentionReason: null,
  };
}

function attention(
  base: EventBase,
  reason: string,
  object: { customer?: unknown; charge?: unknown },
): SubscriptionSync {
  return {
    ...base,
    action: "attention",
    businessId: null,
    stripeCustomerId: idOf(object.customer, "cus_"),
    stripeSubscriptionId: null,
    plan: null,
    status: null,
    currentPeriodEnd: null,
    attentionReason: reason,
  };
}

function empty(base: EventBase, action: SubscriptionSyncAction): SubscriptionSync {
  return {
    ...base,
    action,
    businessId: null,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    plan: null,
    status: null,
    currentPeriodEnd: null,
    attentionReason: null,
  };
}

function firstCatalogPrice(
  subscription: Stripe.Subscription,
  catalog: PlanCatalog,
): string | null {
  for (const item of subscription.items.data) {
    const priceId = idOf(item.price, "price_");
    if (priceId !== null && planForPriceId(catalog, priceId) !== null) {
      return priceId;
    }
  }
  return null;
}

function firstInvoicePrice(
  invoice: Stripe.Invoice,
  catalog: PlanCatalog,
): string | null {
  for (const line of invoice.lines.data) {
    const priceId = priceIdFromInvoiceLine(line);
    if (priceId !== null && planForPriceId(catalog, priceId) !== null) {
      return priceId;
    }
  }
  return null;
}

function priceIdFromInvoiceLine(line: Stripe.InvoiceLineItem): string | null {
  const pricing = recordOf(line);
  const price = pricing["price"];
  return idOf(price, "price_");
}

function businessIdFromSubscriptionDetails(invoice: Stripe.Invoice): string | null {
  const parent = recordOf(invoice)["parent"];
  if (!isRecord(parent)) {
    return null;
  }
  const details = parent["subscription_details"];
  if (!isRecord(details)) {
    return null;
  }
  const metadata = details["metadata"];
  if (!isRecord(metadata) || typeof metadata["businessId"] !== "string") {
    return null;
  }
  return businessIdFromMetadata({ businessId: metadata["businessId"] });
}

function subscriptionIdFromInvoice(invoice: Stripe.Invoice): string | null {
  const direct = recordOf(invoice)["subscription"];
  const directId = idOf(direct, "sub_");
  if (directId !== null) {
    return directId;
  }
  const parent = recordOf(invoice)["parent"];
  if (!isRecord(parent)) {
    return null;
  }
  const details = parent["subscription_details"];
  if (!isRecord(details)) {
    return null;
  }
  return idOf(details["subscription"], "sub_");
}

function periodEnd(subscription: Stripe.Subscription): Date | null {
  const item = subscription.items.data[0];
  const fromItem = item === undefined ? null : readUnix(item, "current_period_end");
  return fromUnix(fromItem ?? readUnix(subscription, "current_period_end"));
}

function invoicePeriodEnd(invoice: Stripe.Invoice): Date | null {
  const line = invoice.lines.data[0];
  if (line === undefined) {
    return null;
  }
  const period = recordOf(line)["period"];
  if (!isRecord(period)) {
    return null;
  }
  return fromUnix(typeof period["end"] === "number" ? period["end"] : null);
}

function idOf(value: unknown, prefix: string): string | null {
  if (typeof value === "string") {
    return value.startsWith(prefix) ? value : null;
  }
  if (isRecord(value) && typeof value["id"] === "string") {
    return value["id"].startsWith(prefix) ? value["id"] : null;
  }
  return null;
}

function readUnix(value: object, key: string): number | null {
  if (!(key in value)) {
    return null;
  }
  const unix = recordOf(value)[key];
  return typeof unix === "number" ? unix : null;
}

function fromUnix(unix: number | null): Date | null {
  return unix === null ? null : new Date(unix * 1000);
}

function recordOf(value: object): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

type EventBase = {
  eventId: string;
  eventType: string;
  occurredAt: Date;
};
