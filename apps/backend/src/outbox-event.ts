import type { Prisma } from "@cleaning-platform/database";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OutboxJob = {
  eventId: string;
  businessId: string;
  deduplicationKey: string;
  queued: boolean;
};

/**
 * Insert one outbox row on the caller's open business transaction.
 * The same deduplication key does not insert a second row.
 * Publish only after this transaction commits.
 */
export async function enqueueOutboxEvent(
  tx: Prisma.TransactionClient,
  input: {
    businessId: string;
    eventType: string;
    entityType: string;
    entityId: string;
    deduplicationKey: string;
    payload?: Prisma.InputJsonValue | null;
  },
): Promise<OutboxJob> {
  const rows = await tx.$queryRaw<Array<{ id: string | null }>>`
    SELECT public.current_business_id()::text AS id
  `;
  const current = rows[0]?.id ?? null;
  if (current === null || current.toLowerCase() !== input.businessId.toLowerCase()) {
    throw new Error("The outbox event business context was not set.");
  }
  const eventType = label(input.eventType, 100);
  const entityType = label(input.entityType, 100);
  const deduplicationKey = label(input.deduplicationKey, 255);
  if (
    eventType === null ||
    entityType === null ||
    deduplicationKey === null ||
    !uuidPattern.test(input.entityId)
  ) {
    throw new Error("The outbox event is not valid.");
  }
  const existing = await tx.outboxEvent.findUnique({
    where: { deduplicationKey },
    select: { id: true, businessId: true, deduplicationKey: true },
  });
  if (existing !== null) {
    if (existing.businessId === null || existing.businessId.toLowerCase() !== current.toLowerCase()) {
      throw new Error("The outbox event is not valid.");
    }
    return {
      eventId: existing.id,
      businessId: current,
      deduplicationKey: existing.deduplicationKey,
      queued: false,
    };
  }
  const created = await tx.outboxEvent.create({
    data: {
      businessId: current,
      eventType,
      entityType,
      entityId: input.entityId,
      deduplicationKey,
      status: "PENDING",
      ...(input.payload === undefined || input.payload === null ? {} : { payload: input.payload }),
    },
    select: { id: true, deduplicationKey: true },
  });
  return {
    eventId: created.id,
    businessId: current,
    deduplicationKey: created.deduplicationKey,
    queued: true,
  };
}

function label(value: string, max: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) {
    return null;
  }
  return trimmed;
}
