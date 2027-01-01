import { getPrismaClient, type Prisma } from "@cleaning-platform/database";

/** Seed transactions are long because one business graph is written together. */
export async function withSeedBusinessContext<T>(
  businessId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const prisma = getPrismaClient("app_api");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.business_id', ${businessId}, true)`;
    return run(tx);
  }, { maxWait: 20_000, timeout: 600_000 });
}
