import { randomUUID } from "node:crypto";
import type { Prisma } from "@cleaning-platform/database";
import { assertProcessLogin } from "./process-login.js";
import { recordOutboxRetry, type RetryClock } from "./record-job-retry.js";
import { PermanentJobFailure } from "./retry-schedule.js";
import { openTrustedBusiness } from "./trusted-business.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ProcessedJob<T> =
  | { outcome: "processed"; value: T; processedEventId: string }
  | { outcome: "already-processed"; processedEventId: string }
  | { outcome: "skipped" };

/**
 * Run one published outbox job as app_worker.
 * The business change and the ProcessedEvent row commit together.
 * The same event and handler do nothing the next time.
 */
export async function processOutboxJob<T>(
  job: { eventId: string; businessId: string },
  handlerName: string,
  run: (
    tx: Prisma.TransactionClient,
    scope: { businessId: string; eventId: string },
  ) => Promise<T>,
  clock: RetryClock = {},
): Promise<ProcessedJob<T>> {
  assertProcessLogin("app_worker");
  const name = label(handlerName);
  if (name === null || !uuidPattern.test(job.eventId)) {
    throw new Error("The outbox job is not valid.");
  }
  const now = clock.now ?? new Date();
  try {
    return await runPublishedJob(job, name, run, now);
  } catch (error) {
    const cause = handlerCause(error);
    if (cause !== null) {
      await recordOutboxRetry(job, "PUBLISHED", clock, {
        permanent: cause instanceof PermanentJobFailure,
      });
      throw cause;
    }
    throw error;
  }
}

async function runPublishedJob<T>(
  job: { eventId: string; businessId: string },
  name: string,
  run: (
    tx: Prisma.TransactionClient,
    scope: { businessId: string; eventId: string },
  ) => Promise<T>,
  now: Date,
): Promise<ProcessedJob<T>> {
  return openTrustedBusiness(job.businessId, async (tx) => {
    const session = await tx.$queryRaw<Array<{ role: string }>>`
      SELECT current_user AS role
    `;
    if (session[0]?.role !== "app_worker") {
      throw new Error("DB_USER must be app_worker");
    }
    const row = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { id: true, businessId: true, status: true, nextAttemptAt: true },
    });
    if (
      row === null ||
      row.businessId === null ||
      row.businessId.toLowerCase() !== job.businessId.toLowerCase() ||
      row.status !== "PUBLISHED" ||
      row.nextAttemptAt.getTime() > now.getTime()
    ) {
      return { outcome: "skipped" as const };
    }
    const businessId = row.businessId;
    const recorded = await tx.processedEvent.findUnique({
      where: { eventId_handlerName: { eventId: row.id, handlerName: name } },
      select: { id: true },
    });
    if (recorded !== null) {
      return { outcome: "already-processed" as const, processedEventId: recorded.id };
    }
    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "ProcessedEvent" ("id", "eventId", "handlerName")
      VALUES (${randomUUID()}::uuid, ${row.id}::uuid, ${name})
      ON CONFLICT ("eventId", "handlerName") DO NOTHING
      RETURNING "id"
    `;
    const processedId = inserted[0]?.id;
    if (processedId === undefined) {
      const existing = await tx.processedEvent.findUnique({
        where: { eventId_handlerName: { eventId: row.id, handlerName: name } },
        select: { id: true },
      });
      if (existing === null) {
        throw new Error("The outbox job was already processed.");
      }
      return { outcome: "already-processed" as const, processedEventId: existing.id };
    }
    let value: T;
    try {
      value = await run(tx, { businessId, eventId: row.id });
    } catch (cause) {
      throw new JobHandlerFailure(cause);
    }
    await tx.outboxEvent.updateMany({
      where: { id: row.id, businessId, status: "PUBLISHED" },
      data: { lastError: null },
    });
    return {
      outcome: "processed" as const,
      value,
      processedEventId: processedId,
    };
  });
}

class JobHandlerFailure extends Error {
  readonly handlerError: unknown;

  constructor(handlerError: unknown) {
    super("The job handler failed.");
    this.name = "JobHandlerFailure";
    this.handlerError = handlerError;
  }
}

function handlerCause(error: unknown): unknown | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    if (current instanceof JobHandlerFailure) {
      return current.handlerError;
    }
    current = current.cause;
  }
  return null;
}

function label(value: string): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > 100) {
    return null;
  }
  return trimmed;
}
