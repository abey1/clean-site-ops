import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client.js";

const globalForPrisma = globalThis as typeof globalThis & {
  __cleaningPlatformPrisma?: PrismaClient;
};

// One client per process. Business-scoped work uses withBusinessContext().
// This helper does not choose a business and does not bypass authorization.
export function getPrismaClient(): PrismaClient {
  const existing = globalForPrisma.__cleaningPlatformPrisma;
  if (existing) {
    return existing;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. The API must connect as app_api and the worker as app_worker.",
    );
  }

  const requestedPoolMax = Number(process.env.DATABASE_POOL_MAX ?? "5");
  const max = Number.isInteger(requestedPoolMax) && requestedPoolMax > 0 ? requestedPoolMax : 5;
  const adapter = new PrismaPg({ connectionString, max });
  const client = new PrismaClient({ adapter });
  globalForPrisma.__cleaningPlatformPrisma = client;
  return client;
}
