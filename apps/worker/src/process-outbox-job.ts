import { randomUUID } from "node:crypto";
import type { Prisma } from "@cleaning-platform/database";
import { assertProcessLogin } from "./process-login.js";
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
): Promise<ProcessedJob<T>> {
  assertProcessLogin("app_worker");
  const name = label(handlerName);
  if (name === null || !uuidPattern.test(job.eventId)) {
    throw new Error("The outbox job is not valid.");
  }
  return openTrustedBusiness(job.businessId, async (tx) => {
    const session = await tx.$queryRaw<Array<{ role: string }>>`
      SELECT current_user AS role
    `;
    if (session[0]?.role !== "app_worker") {
      throw new Error("DB_USER must be app_worker");
    }
    const row = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { id: true, businessId: true, status: true },
    });
    if (
      row === null ||
      row.businessId === null ||
      row.businessId.toLowerCase() !== job.businessId.toLowerCase() ||
      row.status !== "PUBLISHED"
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
    const value = await run(tx, { businessId, eventId: row.id });
    return {
      outcome: "processed" as const,
      value,
      processedEventId: processedId,
    };
  });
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
