import { assertProcessLogin } from "./process-login.js";
import {
  MAX_OUTBOX_ATTEMPTS,
  PERMANENT_ERROR,
  RETRY_ERROR,
  scheduledAttempt,
} from "./retry-schedule.js";
import { openTrustedBusiness } from "./trusted-business.js";

export type RetryClock = {
  now?: Date;
  random?: () => number;
};

/**
 * Store one outbox failure on the same row. A permanent failure, or the sixth
 * recoverable failure, sets status FAILED and does not schedule another try.
 */
export async function recordOutboxRetry(
  job: { eventId: string; businessId: string },
  status: "PENDING" | "PUBLISHED",
  clock: RetryClock = {},
  failure: { permanent: boolean } = { permanent: false },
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
    const stop = failure.permanent || attemptCount >= MAX_OUTBOX_ATTEMPTS;
    await tx.outboxEvent.updateMany({
      where: {
        id: job.eventId,
        businessId: current.businessId,
        status,
        attemptCount: current.attemptCount,
      },
      data: stop
        ? {
            status: "FAILED",
            attemptCount,
            lastError: failure.permanent ? PERMANENT_ERROR : RETRY_ERROR,
          }
        : {
            attemptCount,
            lastError: RETRY_ERROR,
            nextAttemptAt: scheduledAttempt(attemptCount, now, random),
          },
    });
  });
}

/**
 * Store one recoverable notification delivery failure.
 * The delivery stays pending until the sixth failure, which is kept for review.
 * Nothing is sent. The next wait is the same schedule as an outbox job.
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
    const attemptCount = current.attemptCount + 1;
    const exhausted = attemptCount >= MAX_OUTBOX_ATTEMPTS;
    const saved = await tx.notificationDelivery.updateMany({
      where: { id: current.id, deliveryStatus: "PENDING", attemptCount: current.attemptCount },
      data: exhausted
        ? { attemptCount, lastError: RETRY_ERROR, deliveryStatus: "FAILED" }
        : { attemptCount, lastError: RETRY_ERROR },
    });
    return saved.count === 1 ? "recorded" : "missing";
  });
}
