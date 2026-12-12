import { createHash, randomUUID } from "node:crypto";
import {
  interpretStripeEvent,
  type PlanCatalog,
} from "@cleaning-platform/billing";
import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";

type StripeEvent = Parameters<typeof interpretStripeEvent>[0];

const handlerName = "sub004-stripe";
const knownStripeStatuses = new Set(["active", "past_due", "canceled", "unpaid", "incomplete"]);
const namespace = uuidToBytes("6f1e4b1a-7c2d-4e5f-8a9b-0c1d2e3f4a5b");

export type StripeWebhookResult = {
  outcome: "updated" | "already-processed" | "ignored";
  stripeStatus: string | null;
};

/**
 * Apply one verified Stripe event to the existing subscription for its business.
 * A repeated event does nothing. This does not set the subscription active.
 */
export async function applyVerifiedStripeEvent(
  event: StripeEvent,
  catalog: PlanCatalog,
): Promise<StripeWebhookResult> {
  const sync = interpretStripeEvent(event, catalog);
  const stripeStatus = unrecognisedStatus(event);
  if (sync.action !== "sync" || sync.businessId === null) {
    return { outcome: "ignored", stripeStatus };
  }
  const businessId = sync.businessId;
  const recordId = processedEventIdForStripeEvent(event.id);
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
      select: { id: true },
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
    const data: {
      stripeCustomerId?: string;
      stripeSubscriptionId?: string;
      status?: "incomplete" | "past_due" | "canceled" | "unpaid";
    } = {};
    if (sync.stripeCustomerId !== null) {
      data.stripeCustomerId = sync.stripeCustomerId;
    }
    if (sync.stripeSubscriptionId !== null) {
      data.stripeSubscriptionId = sync.stripeSubscriptionId;
    }
    if (sync.status !== null && sync.status !== "active") {
      data.status = sync.status;
    }
    if (Object.keys(data).length === 0) {
      return { outcome: "ignored" as const, stripeStatus };
    }
    const saved = await tx.subscription.updateMany({
      where: { id: current.id, businessId },
      data,
    });
    if (saved.count !== 1) {
      throw new Error("The subscription was not updated.");
    }
    return { outcome: "updated" as const, stripeStatus };
  });
}

export function processedEventIdForStripeEvent(stripeEventId: string): string {
  const hash = createHash("sha1").update(namespace).update(stripeEventId, "utf8").digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

function uuidToBytes(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, ""), "hex");
}
