import type { Prisma } from "./generated/client.js";
import { clientForBusinessContext } from "./client.js";

declare const verifiedBusinessIdBrand: unique symbol;

/** A business UUID accepted only after the server has verified membership. */
export type VerifiedBusinessId = string & {
  readonly [verifiedBusinessIdBrand]: true;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Mark a business id as safe to pass to the database.
 * Call this only after UserRole membership has been verified for the
 * authenticated user, or after a worker has validated the business id on a
 * trusted job record. Do not pass a request parameter straight through.
 */
export function verifiedBusinessId(businessId: string): VerifiedBusinessId {
  if (
    !uuidPattern.test(businessId) ||
    businessId === "00000000-0000-0000-0000-000000000000"
  ) {
    throw new Error("A verified business id must be a non-nil UUID.");
  }
  return businessId as VerifiedBusinessId;
}

/**
 * Run database work in one transaction after setting the transaction-local
 * business context. The setting ends when the transaction commits or rolls
 * back, including when the connection returns to the pool.
 *
 * The API process uses the app_api pool. The worker uses app_worker and passes
 * the business id from the trusted job. A reporting process uses app_reporting.
 * app_public_report is rejected: that pool must not take a caller-supplied
 * business id.
 */
export async function withBusinessContext<T>(
  businessId: VerifiedBusinessId,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const prisma = clientForBusinessContext();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.business_id', ${businessId}, true)`;
    return run(tx);
  });
}
