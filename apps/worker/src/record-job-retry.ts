import { assertProcessLogin } from "./process-login.js";
import { RETRY_ERROR, scheduledAttempt } from "./retry-schedule.js";
import { openTrustedBusiness } from "./trusted-business.js";

export type RetryClock = {
  now?: Date;
  random?: () => number;
};

/**
 * Store one recoverable outbox failure. The row stays in its current status
 * and is not run again until nextAttemptAt.
 */
export async function recordOutboxRetry(
  job: { eventId: string; businessId: string },
  status: "PENDING" | "PUBLISHED",
  clock: RetryClock = {},
): Promise<void> {
  const now = clock.now ?? new Date();
  const random = clock.random ?? Math.random;
  await openTrustedBusiness(job.businessId, async (tx) => {
    const current = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { businessId: true, status: true, attemptCount: true },
    });
    if (
      current === null ||
      current.businessId === null ||
      current.businessId.toLowerCase() !== job.businessId.toLowerCase() ||
      current.status !== status
    ) {
      return;
    }
    const attemptCount = current.attemptCount + 1;
    await tx.outboxEvent.updateMany({
      where: {
        id: job.eventId,
        businessId: current.businessId,
        status,
        attemptCount: current.attemptCount,
      },
      data: {
        attemptCount,
        lastError: RETRY_ERROR,
        nextAttemptAt: scheduledAttempt(attemptCount, now, random),
      },
    });
  });
}

/**
 * Store one recoverable notification delivery failure.
 * The delivery stays pending. Nothing is sent. The next wait is the same
 * schedule as an outbox job, counted from this update.
 */
export async function recordDeliveryRetry(input: {
  businessId: string;
  deliveryId: string;
}): Promise<"recorded" | "missing"> {
  assertProcessLogin("app_worker");
  return openTrustedBusiness(input.businessId, async (tx) => {
    const current = await tx.notificationDelivery.findFirst({
      where: {
        id: input.deliveryId,
        deliveryStatus: "PENDING",
        notification: { businessId: input.businessId },
      },
      select: { id: true, attemptCount: true },
    });
    if (current === null) {
      return "missing";
    }
    const saved = await tx.notificationDelivery.updateMany({
      where: { id: current.id, deliveryStatus: "PENDING", attemptCount: current.attemptCount },
      data: {
        attemptCount: current.attemptCount + 1,
        lastError: RETRY_ERROR,
      },
    });
    return saved.count === 1 ? "recorded" : "missing";
  });
}
