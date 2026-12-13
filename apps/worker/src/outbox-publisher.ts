import type { Prisma } from "@cleaning-platform/database";
import { recordOutboxRetry, type RetryClock } from "./record-job-retry.js";
import { PermanentJobFailure } from "./retry-schedule.js";
import { openTrustedBusiness } from "./trusted-business.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OutboxMessage = {
  eventId: string;
  businessId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  deduplicationKey: string;
  payload: Prisma.JsonValue | null;
};

const acceptQuietly = (_message: OutboxMessage): void => {
  // No Service Bus namespace is configured. Accept the event and do not log the payload.
};

let deliver: (message: OutboxMessage) => void = acceptQuietly;

/** Hand a committed outbox event to the local publisher. The payload is not logged. */
export function deliverOutboxMessage(message: OutboxMessage): void {
  deliver(message);
}

/** Tests replace the sender so they can see the handoff. The worker does not keep it. */
export function setOutboxDelivery(next: (message: OutboxMessage) => void): void {
  deliver = next;
}

export function resetOutboxDelivery(): void {
  deliver = acceptQuietly;
}

export type PublishedOutbox =
  | { outcome: "published" }
  | { outcome: "unpublished" }
  | { outcome: "already-published" };

/**
 * Forward one committed outbox job.
 * The business id is the id stored on that job. A failed handoff leaves the row
 * unpublished and waits until nextAttemptAt before another send.
 */
export async function publishCommittedOutbox(
  job: {
    eventId: string;
    businessId: string;
  },
  clock: RetryClock = {},
): Promise<PublishedOutbox> {
  if (!uuidPattern.test(job.eventId)) {
    return { outcome: "unpublished" };
  }
  const now = clock.now ?? new Date();
  const read = await openTrustedBusiness(job.businessId, async (tx) => {
    const row = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: {
        id: true,
        businessId: true,
        eventType: true,
        entityType: true,
        entityId: true,
        deduplicationKey: true,
        payload: true,
        status: true,
        nextAttemptAt: true,
      },
    });
    if (row === null || row.businessId === null) {
      return { kind: "missing" as const };
    }
    if (row.businessId.toLowerCase() !== job.businessId.toLowerCase()) {
      return { kind: "missing" as const };
    }
    if (row.status === "PUBLISHED") {
      return { kind: "published" as const };
    }
    if (row.status !== "PENDING") {
      return { kind: "held" as const };
    }
    if (row.nextAttemptAt.getTime() > now.getTime()) {
      return { kind: "waiting" as const };
    }
    const message: OutboxMessage = {
      eventId: row.id,
      businessId: row.businessId,
      eventType: row.eventType,
      entityType: row.entityType,
      entityId: row.entityId,
      deduplicationKey: row.deduplicationKey,
      payload: row.payload,
    };
    return { kind: "pending" as const, message };
  });
  if (read.kind === "published") {
    return { outcome: "already-published" };
  }
  if (read.kind !== "pending") {
    return { outcome: "unpublished" };
  }
  try {
    deliverOutboxMessage(read.message);
  } catch (error) {
    await recordOutboxRetry(job, "PENDING", clock, {
      permanent: error instanceof PermanentJobFailure,
    });
    return { outcome: "unpublished" };
  }
  const marked = await openTrustedBusiness(job.businessId, async (tx) => {
    return tx.outboxEvent.updateMany({
      where: { id: job.eventId, status: "PENDING", businessId: read.message.businessId },
      data: { status: "PUBLISHED", publishedAt: new Date(), lastError: null },
    });
  });
  if (marked.count === 1) {
    return { outcome: "published" };
  }
  const again = await openTrustedBusiness(job.businessId, async (tx) => {
    return tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { status: true },
    });
  });
  if (again?.status === "PUBLISHED") {
    return { outcome: "already-published" };
  }
  return { outcome: "unpublished" };
}
