import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";

/**
 * Read the business id from the transaction after membership and subscription
 * checks have already allowed this business. The id in the response is the
 * value row-level security can see, not a business id from the request.
 */
export async function readVerifiedBusinessId(businessId: string): Promise<string | null> {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string | null }>>`
      SELECT public.current_business_id()::text AS id
    `;
    const current = rows[0]?.id ?? null;
    if (current === null || current.toLowerCase() !== businessId.toLowerCase()) {
      return null;
    }
    const business = await tx.business.findUnique({
      where: { id: current },
      select: { id: true },
    });
    return business?.id ?? null;
  });
}
