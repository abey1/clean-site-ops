import { createHash, randomUUID } from "node:crypto";
import {
  interpretStripeEvent,
  isPlanCode,
  type PlanCatalog,
  type PlanCode,
} from "@cleaning-platform/billing";
import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";

type StripeEvent = Parameters<typeof interpretStripeEvent>[0];

const handlerName = "sub004-stripe";
const orderHandlerName = "sub016-order";
const knownStripeStatuses = new Set(["active", "past_due", "canceled", "unpaid", "incomplete"]);
const stripeNamespace = uuidToBytes("6f1e4b1a-7c2d-4e5f-8a9b-0c1d2e3f4a5b");
const orderNamespace = uuidToBytes("c4e8a1d2-6b30-4f7a-9e15-2d8c0b7a6f41");

export type StripeWebhookResult = {
  outcome: "updated" | "already-processed" | "ignored";
  stripeStatus: string | null;
};

/**
 * Apply one verified Stripe event to the existing subscription for its business.
 * A repeated event does nothing. An older event does not replace a newer status,
 * period end, or stored Stripe id. A paid invoice that names the subscription
 * and includes a period end sets status active and currentPeriodEnd. A later
 * paid invoice refreshes that period and returns incomplete, active, past_due,
 * or unpaid to active. A newer paid invoice also returns canceled to active.
 * An older paid invoice leaves a canceled subscription canceled. A different plan is stored
 * when a subscription update or paid invoice names that price and the event
 * is not older. The same price leaves the stored plan. Hosted Checkout
 * leaves that business id on the subscription, and that invoice can still open
 * an incomplete subscription after a newer Checkout event.
 */
export async function applyVerifiedStripeEvent(
  event: StripeEvent,
  catalog: PlanCatalog,
): Promise<StripeWebhookResult> {
  const sync = withInvoiceBusiness(event, interpretStripeEvent(event, catalog));
  const stripeStatus = unrecognisedStatus(event);
  if (sync.action !== "sync" || sync.businessId === null) {
    return { outcome: "ignored", stripeStatus };
  }
  const businessId = sync.businessId;
  const recordId = processedEventIdForStripeEvent(event.id);
  const occurredSeconds = Math.floor(sync.occurredAt.getTime() / 1000);
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string | null }>>`
      SELECT public.current_business_id()::text AS id
    `;
    const currentBusiness = rows[0]?.id ?? null;
    if (currentBusiness === null || currentBusiness.toLowerCase() !== businessId.toLowerCase()) {
      throw new Error("The webhook business context was not set.");
    }
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: { id: true },
    });
    if (business === null) {
      return { outcome: "ignored" as const, stripeStatus };
    }
    const current = await tx.subscription.findUnique({
      where: { businessId },
      select: {
        id: true,
        plan: true,
        status: true,
        stripeCustomerId: true,
        stripeSubscriptionId: true,
      },
    });
    if (current === null) {
      return { outcome: "ignored" as const, stripeStatus };
    }
    const recorded = await tx.processedEvent.findUnique({
      where: { eventId_handlerName: { eventId: recordId, handlerName } },
      select: { id: true },
    });
    if (recorded !== null) {
      return { outcome: "already-processed" as const, stripeStatus: null };
    }
    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "ProcessedEvent" ("id", "eventId", "handlerName")
      VALUES (${randomUUID()}::uuid, ${recordId}::uuid, ${handlerName})
      ON CONFLICT ("eventId", "handlerName") DO NOTHING
      RETURNING "id"
    `;
    if (inserted[0]?.id === undefined) {
      return { outcome: "already-processed" as const, stripeStatus: null };
    }
    const watermarkId = processedEventIdForBusinessOrder(businessId);
    await tx.$executeRaw`
      INSERT INTO "ProcessedEvent" ("id", "eventId", "handlerName", "processedAt")
      VALUES (${randomUUID()}::uuid, ${watermarkId}::uuid, ${orderHandlerName}, to_timestamp(0))
      ON CONFLICT ("eventId", "handlerName") DO NOTHING
    `;
    const locked = await tx.$queryRaw<Array<{ older: boolean }>>`
      SELECT ("processedAt" > to_timestamp(${occurredSeconds})) AS older
      FROM "ProcessedEvent"
      WHERE "eventId" = ${watermarkId}::uuid AND "handlerName" = ${orderHandlerName}
      FOR UPDATE
    `;
    const older = locked[0]?.older;
    if (older === undefined) {
      throw new Error("The webhook event order was not recorded.");
    }
    if (
      current.status === "active" &&
      current.stripeSubscriptionId !== null &&
      sync.stripeSubscriptionId !== null &&
      sync.stripeSubscriptionId !== current.stripeSubscriptionId
    ) {
      if (!older) {
        await advanceWebhookOrder(tx, watermarkId, occurredSeconds);
      }
      return { outcome: "ignored" as const, stripeStatus };
    }
    const data: {
      stripeCustomerId?: string;
      stripeSubscriptionId?: string;
      plan?: PlanCode;
      status?: "incomplete" | "active" | "past_due" | "canceled" | "unpaid";
      currentPeriodEnd?: Date;
    } = {};
    if (sync.stripeCustomerId !== null && (!older || current.stripeCustomerId === null)) {
      data.stripeCustomerId = sync.stripeCustomerId;
    }
    if (sync.stripeSubscriptionId !== null && (!older || current.stripeSubscriptionId === null)) {
      data.stripeSubscriptionId = sync.stripeSubscriptionId;
    }
    const activation = paidInvoiceActivation(event, sync);
    if (
      activation !== null &&
      ((current.status === "canceled" && !older) ||
        (renewsFromPaidInvoice(current.status) && (!older || current.status === "incomplete")))
    ) {
      data.status = activation.status;
      data.currentPeriodEnd = activation.currentPeriodEnd;
    } else if (!older && sync.status !== null && sync.status !== "active") {
      data.status = sync.status;
    }
    if (
      !older &&
      sync.plan !== null &&
      isPlanCode(current.plan) &&
      sync.plan !== current.plan &&
      confirmsPlanPrice(event)
    ) {
      data.plan = sync.plan;
    }
    if (Object.keys(data).length === 0) {
      if (!older) {
        await advanceWebhookOrder(tx, watermarkId, occurredSeconds);
      }
      return { outcome: "ignored" as const, stripeStatus };
    }
    const saved = await tx.subscription.updateMany({
      where: { id: current.id, businessId },
      data,
    });
    if (saved.count !== 1) {
      throw new Error("The subscription was not updated.");
    }
    if (!older) {
      await advanceWebhookOrder(tx, watermarkId, occurredSeconds);
    }
    return { outcome: "updated" as const, stripeStatus };
  });
}

export function processedEventIdForStripeEvent(stripeEventId: string): string {
  return uuidV5(stripeNamespace, stripeEventId);
}

export function processedEventIdForBusinessOrder(businessId: string): string {
  return uuidV5(orderNamespace, businessId);
}

async function advanceWebhookOrder(
  tx: Prisma.TransactionClient,
  watermarkId: string,
  occurredSeconds: number,
): Promise<void> {
  const saved = await tx.$executeRaw`
    UPDATE "ProcessedEvent"
    SET "processedAt" = to_timestamp(${occurredSeconds})
    WHERE "eventId" = ${watermarkId}::uuid
      AND "handlerName" = ${orderHandlerName}
      AND "processedAt" <= to_timestamp(${occurredSeconds})
  `;
  if (saved !== 1) {
    throw new Error("The webhook event order was not recorded.");
  }
}

const businessIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function withInvoiceBusiness<T extends { businessId: string | null }>(
  event: StripeEvent,
  sync: T,
): T {
  if (sync.businessId !== null) {
    return sync;
  }
  if (event.type !== "invoice.paid" && event.type !== "invoice.payment_failed") {
    return sync;
  }
  const businessId = invoiceBusinessId(event);
  return businessId === null ? sync : { ...sync, businessId };
}

function invoiceBusinessId(event: StripeEvent): string | null {
  const invoice = event.data.object;
  if (typeof invoice !== "object" || invoice === null) {
    return null;
  }
  const record = invoice as {
    metadata?: { businessId?: unknown };
    parent?: { subscription_details?: { metadata?: { businessId?: unknown } } };
  };
  return (
    businessUuid(record.metadata?.businessId) ??
    businessUuid(record.parent?.subscription_details?.metadata?.businessId)
  );
}

function businessUuid(value: unknown): string | null {
  if (typeof value !== "string" || !businessIdPattern.test(value)) {
    return null;
  }
  const normalised = value.toLowerCase();
  return normalised === "00000000-0000-0000-0000-000000000000" ? null : normalised;
}

function confirmsPlanPrice(event: StripeEvent): boolean {
  return event.type === "customer.subscription.updated" || event.type === "invoice.paid";
}

function renewsFromPaidInvoice(status: string): boolean {
  return status === "incomplete" || status === "active" || status === "past_due" || status === "unpaid";
}

function paidInvoiceActivation(
  event: StripeEvent,
  sync: ReturnType<typeof interpretStripeEvent>,
): { status: "active"; currentPeriodEnd: Date } | null {
  if (event.type !== "invoice.paid" || sync.status !== "active") {
    return null;
  }
  if (sync.stripeSubscriptionId === null || sync.currentPeriodEnd === null) {
    return null;
  }
  return { status: "active", currentPeriodEnd: sync.currentPeriodEnd };
}

function unrecognisedStatus(event: StripeEvent): string | null {
  if (!event.type.startsWith("customer.subscription.")) {
    return null;
  }
  const status = "status" in event.data.object ? event.data.object.status : null;
  if (typeof status !== "string" || knownStripeStatuses.has(status)) {
    return null;
  }
  return status;
}

function uuidV5(namespace: Buffer, name: string): string {
  const hash = createHash("sha1").update(namespace).update(name, "utf8").digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function uuidToBytes(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, ""), "hex");
}
