import { getPrismaClient } from "@cleaning-platform/database";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export async function assertSafeDevelopmentTarget(): Promise<{ database: string; role: string }> {
  const appEnv = process.env.APP_ENV?.trim() ?? "";
  if (appEnv !== "development" && appEnv !== "test") {
    throw new Error("Mock seeding requires APP_ENV=development or APP_ENV=test.");
  }
  if (process.env.MOCK_DATA_SEED?.trim() !== "1") {
    throw new Error("Mock seeding requires MOCK_DATA_SEED=1.");
  }

  const host = process.env.DB_HOST?.trim() ?? "";
  const database = process.env.DB_NAME?.trim() ?? "";
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error("Mock seeding refused a non-local database host.");
  }
  if (database !== "cleaning_platform") {
    throw new Error("Mock seeding refused an unexpected database name.");
  }

  const stripe = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (stripe.startsWith("sk_live_") || stripe.startsWith("rk_live_")) {
    throw new Error("Mock seeding refused live Stripe credentials.");
  }

  const emailProvider = process.env.EMAIL_PROVIDER?.trim().toLowerCase() ?? "";
  if (emailProvider === "azure") {
    throw new Error("Mock seeding refused Azure email delivery.");
  }

  const blobEndpoint = process.env.STORAGE_BLOB_ENDPOINT?.trim() ?? "";
  if (blobEndpoint !== "" && !isLocalStorage(blobEndpoint)) {
    throw new Error("Mock seeding refused a non-local blob endpoint.");
  }
  if ((process.env.STORAGE_ACCOUNT_NAME?.trim() ?? "") !== "" && process.env.STORAGE_ACCOUNT_NAME?.trim() !== "devstoreaccount1") {
    throw new Error("Mock seeding refused a non-development storage account.");
  }

  const prisma = getPrismaClient("app_api");
  const rows = await prisma.$queryRaw<Array<{ database: string; role: string }>>`
    SELECT current_database() AS database, current_user AS role
  `;
  const current = rows[0];
  if (current === undefined || current.database !== "cleaning_platform" || current.role !== "app_api") {
    throw new Error("Mock seeding could not confirm the local development database role.");
  }
  return current;
}

export function storageIsLocalDevelopment(): boolean {
  const endpoint = process.env.STORAGE_BLOB_ENDPOINT?.trim() ?? "";
  const account = process.env.STORAGE_ACCOUNT_NAME?.trim() ?? "";
  const key = process.env.AZURITE_ACCOUNT_KEY?.trim() ?? "";
  return endpoint !== "" && isLocalStorage(endpoint) && account === "devstoreaccount1" && key !== "";
}

function isLocalStorage(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return LOCAL_HOSTS.has(url.hostname) && url.pathname.includes("devstoreaccount1");
  } catch {
    return false;
  }
}
