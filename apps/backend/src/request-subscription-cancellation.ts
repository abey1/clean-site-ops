import { randomUUID } from "node:crypto";
import {
  cancelStripeSubscription,
  createStripeClient,
  readBillingConfig,
} from "@cleaning-platform/billing";
import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { openOwnerBusiness } from "./confirm-subscription-plan.js";
import { enqueueOutboxEvent } from "./outbox-event.js";

const handlerName = "sub012-cancel";
const retryDelayMs = 60_000;

export type CancelSubscriptionRequest = {
  subscriptionId: string;
  idempotencyKey: string;
};

export type CancellationRequestResult =
  | { outcome: "requested" }
  | { error: "session" | "forbidden" | "subscription" };

/**
 * Ask Stripe to cancel the owner's subscription.
 * The outbox job is committed before the provider call. Local status stays
 * unchanged until a verified Stripe event confirms cancellation.
 */
export async function requestSubscriptionCancellation(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    now?: Date;
  },
  cancel: (input: CancelSubscriptionRequest) => Promise<void> = cancelLiveSubscription,
): Promise<CancellationRequestResult> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  const prepared = await withBusinessContext(verifiedBusinessId(opened.businessId), (tx) =>
    queueSubscriptionCancellation(tx, opened),
  );
  if (prepared.outcome === "missing") {
    return { error: "subscription" };
  }
  await attemptSubscriptionCancellation(prepared.job, cancel);
  return { outcome: "requested" };
}

/**
 * Queue the cancellation on the caller's open business transaction.
 * A missing Stripe subscription id queues nothing. The same business does not
 * queue a second job.
 */
export async function queueSubscriptionCancellation(
  tx: Prisma.TransactionClient,
  input: { businessId: string; userId: string },
): Promise<
  | { outcome: "missing" }
  | { outcome: "ready"; job: { eventId: string; businessId: string } }
> {
  const subscription = await tx.subscription.findUnique({
    where: { businessId: input.businessId },
    select: { id: true, status: true, stripeSubscriptionId: true },
  });
  const stripeSubscriptionId = subscription?.stripeSubscriptionId ?? null;
  if (
    subscription === null ||
    stripeSubscriptionId === null ||
    !stripeSubscriptionId.startsWith("sub_")
  ) {
    return { outcome: "missing" };
  }
  const job = await enqueueOutboxEvent(tx, {
    businessId: input.businessId,
    eventType: "subscription.cancel",
    entityType: "Subscription",
    entityId: subscription.id,
    deduplicationKey: cancellationKey(input.businessId),
  });
  if (job.queued) {
    await appendAuditEvent(tx, {
      businessId: input.businessId,
      actorUserId: input.userId,
      entityType: "Subscription",
      entityId: subscription.id,
      action: "SUBSCRIPTION_CANCEL_REQUESTED",
      beforeData: { status: subscription.status },
      afterData: { requested: true },
    });
  }
  return { outcome: "ready", job };
}

export async function attemptSubscriptionCancellation(
  job: { eventId: string; businessId: string },
  cancel: (input: CancelSubscriptionRequest) => Promise<void>,
): Promise<"sent" | "retry" | "already-processed"> {
  const ready = await withBusinessContext(verifiedBusinessId(job.businessId), async (tx) => {
    const row = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { id: true, businessId: true, deduplicationKey: true },
    });
    if (row === null || row.businessId === null || row.businessId.toLowerCase() !== job.businessId.toLowerCase()) {
      return null;
    }
    if (row.deduplicationKey !== cancellationKey(job.businessId)) {
      return null;
    }
    const recorded = await tx.processedEvent.findUnique({
      where: { eventId_handlerName: { eventId: row.id, handlerName } },
      select: { id: true },
    });
    if (recorded !== null) {
      return { recorded: true as const };
    }
    const subscription = await tx.subscription.findUnique({
      where: { businessId: job.businessId },
      select: { stripeSubscriptionId: true },
    });
    return {
      recorded: false as const,
      stripeSubscriptionId: subscription?.stripeSubscriptionId ?? null,
    };
  });
  if (ready === null) {
    return "retry";
  }
  if (ready.recorded) {
    return "already-processed";
  }
  const stripeSubscriptionId = ready.stripeSubscriptionId;
  if (stripeSubscriptionId === null || !stripeSubscriptionId.startsWith("sub_")) {
    await recordCancellationAttempt(job, false);
    return "retry";
  }
  try {
    await cancel({
      subscriptionId: stripeSubscriptionId,
      idempotencyKey: `cancel-${job.businessId.toLowerCase()}`,
    });
  } catch {
    await recordCancellationAttempt(job, false);
    return "retry";
  }
  await recordCancellationAttempt(job, true);
  return "sent";
}

async function recordCancellationAttempt(
  job: { eventId: string; businessId: string },
  sent: boolean,
): Promise<void> {
  await withBusinessContext(verifiedBusinessId(job.businessId), async (tx) => {
    if (sent) {
      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "ProcessedEvent" ("id", "eventId", "handlerName")
        VALUES (${randomUUID()}::uuid, ${job.eventId}::uuid, ${handlerName})
        ON CONFLICT ("eventId", "handlerName") DO NOTHING
        RETURNING "id"
      `;
      if (inserted[0]?.id === undefined) {
        return;
      }
    }
    const saved = await tx.outboxEvent.updateMany({
      where: { id: job.eventId, businessId: job.businessId, status: "PENDING" },
      data: sent
        ? {
            status: "PUBLISHED",
            publishedAt: new Date(),
            attemptCount: { increment: 1 },
            lastError: null,
          }
        : {
            attemptCount: { increment: 1 },
            lastError: "Stripe cancellation was not accepted.",
            nextAttemptAt: new Date(Date.now() + retryDelayMs),
          },
    });
    if (saved.count !== 1) {
      throw new Error("The subscription cancellation was not recorded.");
    }
  });
}

function cancellationKey(businessId: string): string {
  return `sub012-cancel-${businessId.toLowerCase()}`;
}

export async function cancelLiveSubscription(input: CancelSubscriptionRequest): Promise<void> {
  const billing = readBillingConfig();
  await cancelStripeSubscription(createStripeClient(billing.secretKey), input);
}
