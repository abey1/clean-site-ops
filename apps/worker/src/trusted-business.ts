import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";

/**
 * Run one trusted job inside the business stored on that job.
 * The worker does not take a session or a business id from a request.
 */
export async function openTrustedBusiness<T>(
  businessId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string | null }>>`
      SELECT public.current_business_id()::text AS id
    `;
    const current = rows[0]?.id ?? null;
    if (current === null || current.toLowerCase() !== businessId.toLowerCase()) {
      throw new Error("The trusted job business context was not set.");
    }
    const business = await tx.business.findUnique({
      where: { id: current },
      select: { id: true },
    });
    if (business === null) {
      throw new Error("The trusted job business context was not set.");
    }
    return run(tx);
  });
}
