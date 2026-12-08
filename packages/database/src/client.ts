import { PrismaPg } from "@prisma/adapter-pg";
import type { PoolConfig } from "pg";
import { PrismaClient } from "./generated/client.js";

export const runtimeRoles = [
  "app_api",
  "app_worker",
  "app_public_report",
  "app_reporting",
] as const;

export type RuntimeRole = (typeof runtimeRoles)[number];

const passwordEnv: Record<RuntimeRole, string> = {
  app_api: "API_DB_PASSWORD",
  app_worker: "WORKER_DB_PASSWORD",
  app_public_report: "PUBLIC_REPORT_DB_PASSWORD",
  app_reporting: "REPORTING_DB_PASSWORD",
};

type PoolStore = Map<RuntimeRole, PrismaClient>;

const globalForPools = globalThis as typeof globalThis & {
  __cleaningPlatformPools?: PoolStore;
};

const pools: PoolStore = globalForPools.__cleaningPlatformPools ?? new Map();
globalForPools.__cleaningPlatformPools = pools;

/**
 * Return the pool for one runtime login.
 * A second call for the same role returns the same client.
 * A call for another role never returns that client.
 * The password is not included in an error.
 */
export function getPrismaClient(role?: RuntimeRole): PrismaClient {
  const resolved = role === undefined ? resolveProcessRole() : parseRole(role);
  const existing = pools.get(resolved);
  if (existing) {
    return existing;
  }
  const client = new PrismaClient({
    adapter: new PrismaPg(connectionFor(resolved)),
  });
  pools.set(resolved, client);
  return client;
}

/**
 * The client used for transaction-local business context.
 * The public-report login is rejected. Its business id is set inside
 * submit_public_report from the QR label, not by the caller.
 */
export function clientForBusinessContext(): PrismaClient {
  const role = resolveProcessRole();
  if (role === "app_public_report") {
    throw new Error(
      "app_public_report cannot set app.business_id. The public-report function sets the business from the QR label.",
    );
  }
  return getPrismaClient(role);
}

/**
 * Confirm this pool can reach PostgreSQL.
 * The probe is `SELECT 1`. It does not read a tenant table and does not set `app.business_id`.
 * A driver failure is replaced so the message cannot contain a connection string or password.
 */
export async function probeDatabase(role: RuntimeRole): Promise<void> {
  try {
    const prisma = getPrismaClient(role);
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    throw new Error("The database health probe failed.");
  }
}

/** Open the pool and require the session role to be the requested login. */
export async function assertRuntimePool(role: RuntimeRole): Promise<void> {
  const prisma = getPrismaClient(role);
  const rows = await prisma.$queryRaw<Array<{ role: string }>>`
    SELECT current_user AS role
  `;
  const actual = rows[0]?.role;
  if (actual !== role) {
    throw new Error(`The ${role} pool is connected as ${actual ?? "an unknown role"}.`);
  }
}

/** Close every pool opened in this process. */
export async function closePrismaClients(): Promise<void> {
  const open = [...pools.values()];
  pools.clear();
  await Promise.all(open.map((client) => client.$disconnect()));
}

function resolveProcessRole(env: NodeJS.ProcessEnv = process.env): RuntimeRole {
  const url = env.DATABASE_URL?.trim() ?? "";
  const dbUser = env.DB_USER?.trim() ?? "";
  if (url !== "" && dbUser !== "") {
    const fromUrl = roleFromUrl(url);
    const fromUser = parseRole(dbUser);
    if (fromUrl !== fromUser) {
      throw new Error("DATABASE_URL and DB_USER name different database roles.");
    }
    return fromUrl;
  }
  if (dbUser !== "") {
    return parseRole(dbUser);
  }
  if (url !== "") {
    return roleFromUrl(url);
  }
  throw new Error(
    "No database login is configured. Set DATABASE_URL to this process role, or set DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.",
  );
}

function connectionFor(
  role: RuntimeRole,
  env: NodeJS.ProcessEnv = process.env,
): PoolConfig {
  const max = readPoolMax(env);
  const url = env.DATABASE_URL?.trim() ?? "";
  if (url !== "" && safeRoleFromUrl(url) === role) {
    return { connectionString: url, max };
  }
  const location = sharedLocation(env);
  return {
    host: location.host,
    port: location.port,
    database: location.database,
    user: role,
    password: passwordFor(role, env),
    max,
  };
}

function passwordFor(role: RuntimeRole, env: NodeJS.ProcessEnv): string {
  if ((env.DB_USER?.trim() ?? "") === role) {
    const password = env.DB_PASSWORD ?? "";
    if (password !== "") {
      return password;
    }
  }
  const named = env[passwordEnv[role]] ?? "";
  if (named === "") {
    throw new Error(`The ${role} pool has no password configured.`);
  }
  return named;
}

function sharedLocation(env: NodeJS.ProcessEnv): {
  host: string;
  port: number;
  database: string;
} {
  const host = env.DB_HOST?.trim() ?? "";
  const database = env.DB_NAME?.trim() ?? "";
  const portRaw = env.DB_PORT?.trim() ?? "";
  if (host !== "" || database !== "" || portRaw !== "") {
    if (host === "" || database === "" || !/^[1-9][0-9]{0,4}$/.test(portRaw)) {
      throw new Error("Set DB_HOST, DB_PORT, and DB_NAME together.");
    }
    const port = Number(portRaw);
    if (port > 65535) {
      throw new Error("DB_PORT must be a whole number from 1 to 65535.");
    }
    return { host, port, database };
  }
  const url = env.DATABASE_URL?.trim() ?? "";
  if (url !== "") {
    return locationFromUrl(url);
  }
  throw new Error("Set DB_HOST, DB_PORT, and DB_NAME, or set DATABASE_URL for the server address.");
}

function readPoolMax(env: NodeJS.ProcessEnv): number {
  const requested = Number(env.DATABASE_POOL_MAX ?? "5");
  if (Number.isInteger(requested) && requested > 0 && requested <= 100) {
    return requested;
  }
  return 5;
}

function parseRole(value: string): RuntimeRole {
  if (
    value === "app_api" ||
    value === "app_worker" ||
    value === "app_public_report" ||
    value === "app_reporting"
  ) {
    return value;
  }
  throw new Error(
    "A runtime pool must use app_api, app_worker, app_public_report, or app_reporting.",
  );
}

function roleFromUrl(connectionString: string): RuntimeRole {
  const role = safeRoleFromUrl(connectionString);
  if (role === undefined) {
    throw new Error(
      "A runtime pool must use app_api, app_worker, app_public_report, or app_reporting.",
    );
  }
  return role;
}

function safeRoleFromUrl(connectionString: string): RuntimeRole | undefined {
  const parsed = readUrl(connectionString);
  try {
    return parseRole(decodeURIComponent(parsed.username));
  } catch {
    return undefined;
  }
}

function locationFromUrl(connectionString: string): {
  host: string;
  port: number;
  database: string;
} {
  const parsed = readUrl(connectionString);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const port = parsed.port === "" ? 5432 : Number(parsed.port);
  if (
    parsed.hostname === "" ||
    database === "" ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("DATABASE_URL could not be read.");
  }
  return { host: parsed.hostname, port, database };
}

function readUrl(connectionString: string): URL {
  try {
    return new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL could not be read.");
  }
}
