import { assertProcessLogin } from "./process-login.js";
import type { RetryClock } from "./record-job-retry.js";
import { openTrustedBusiness } from "./trusted-business.js";

/**
 * Put one failed outbox row back on the same id.
 * A row that was never published returns to PENDING. A published row returns
 * to PUBLISHED. The attempt count starts again.
 */
export async function replayDeadLetter(
  job: { eventId: string; businessId: string },
  clock: RetryClock = {},
): Promise<"replayed" | "missing"> {
  assertProcessLogin("app_worker");
  const now = clock.now ?? new Date();
  return openTrustedBusiness(job.businessId, async (tx) => {
    const current = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { businessId: true, status: true, publishedAt: true },
    });
    if (
      current === null ||
      current.businessId === null ||
      current.businessId.toLowerCase() !== job.businessId.toLowerCase() ||
      current.status !== "FAILED"
    ) {
      return "missing";
    }
    const saved = await tx.outboxEvent.updateMany({
      where: { id: job.eventId, businessId: current.businessId, status: "FAILED" },
      data: {
        status: current.publishedAt === null ? "PENDING" : "PUBLISHED",
        attemptCount: 0,
        lastError: null,
        nextAttemptAt: now,
      },
    });
    return saved.count === 1 ? "replayed" : "missing";
  });
}
