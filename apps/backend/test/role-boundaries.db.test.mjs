import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fileValues = readEnvFile(resolve(root, ".env"));
const saved = new Map(
  [
    "DATABASE_URL",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD",
    "API_DB_PASSWORD",
    "WORKER_DB_PASSWORD",
    "PUBLIC_REPORT_DB_PASSWORD",
    "REPORTING_DB_PASSWORD",
  ].map((key) => [key, process.env[key]]),
);
const require = createRequire(resolve(root, "packages/database/package.json"));
const { Client } = require("pg");

const { assertProcessLogin: assertApiLogin } = await import("../dist/process-login.js");
const { assertProcessLogin: assertWorkerLogin } = await import(
  "../../worker/dist/process-login.js"
);
const {
  assertRuntimePool,
  closePrismaClients,
  getPrismaClient,
  verifiedBusinessId,
  withBusinessContext,
} = await import("@cleaning-platform/database");

const absentBusinessId = "11111111-1111-4111-8111-111111111111";

after(async () => {
  useRole("app_api");
  const probe = await getPrismaClient("app_api").$queryRaw`
    SELECT to_regclass('public.sec004_probe')::text AS name
  `;
  assert.equal(probe[0]?.name ?? null, null);
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("database role boundaries", { timeout: 30000 }, () => {
  it("keeps each process on its own login", () => {
    assert.throws(
      () => assertApiLogin("app_api", { DB_USER: "cleaning_platform_admin" }),
      /DB_USER must be app_api/,
    );
    assert.throws(
      () => assertApiLogin("app_api", { DB_USER: "app_worker" }),
      /DB_USER must be app_api/,
    );
    assert.throws(
      () =>
        assertApiLogin("app_api", {
          DATABASE_URL: "postgresql://app_migrator:secret-value@127.0.0.1:5432/cleaning_platform",
        }),
      (error) => {
        assert.match(error.message, /DB_USER must be app_api/);
        assert.equal(error.message.includes("secret-value"), false);
        return true;
      },
    );
    assert.doesNotThrow(() => assertApiLogin("app_api", { DB_USER: "app_api" }));
    assert.throws(
      () => assertWorkerLogin("app_worker", { DB_USER: "app_api" }),
      /DB_USER must be app_worker/,
    );
    assert.throws(
      () => assertWorkerLogin("app_worker", {}),
      /DB_USER must be app_worker/,
    );
    assert.doesNotThrow(() =>
      assertWorkerLogin("app_worker", {
        DATABASE_URL: "postgresql://app_worker:secret-value@127.0.0.1:5432/cleaning_platform",
      }),
    );
    assert.throws(() => getPrismaClient("app_migrator"), /runtime pool must use/);
    assert.throws(() => getPrismaClient("cleaning_platform_admin"), /runtime pool must use/);
  });

  it("gives the API and worker only their own database logins", () => {
    const compose = readFileSync(resolve(root, "docker-compose.yml"), "utf8");
    const api = serviceBlock(compose, "api", "worker");
    const worker = serviceBlock(compose, "worker", "pwa");
    assert.match(api, /DB_USER:\s*app_api/);
    assert.match(api, /PUBLIC_REPORT_DB_PASSWORD:/);
    assert.doesNotMatch(api, /DB_USER:\s*app_worker/);
    assert.doesNotMatch(
      api,
      /POSTGRES_WORKER_PASSWORD|POSTGRES_REPORTING_PASSWORD|DIRECT_DATABASE_URL|POSTGRES_PASSWORD:/,
    );
    assert.match(worker, /DB_USER:\s*app_worker/);
    assert.doesNotMatch(worker, /DB_USER:\s*app_api/);
    assert.doesNotMatch(
      worker,
      /POSTGRES_API_PASSWORD|POSTGRES_PUBLIC_REPORT_PASSWORD|POSTGRES_REPORTING_PASSWORD|DIRECT_DATABASE_URL|PUBLIC_REPORT_DB_PASSWORD|POSTGRES_PASSWORD:/,
    );
  });

  it("connects the API pools as app_api and app_public_report", async () => {
    useRole("app_api");
    process.env.PUBLIC_REPORT_DB_PASSWORD = fileValues.POSTGRES_PUBLIC_REPORT_PASSWORD || "";
    delete process.env.WORKER_DB_PASSWORD;
    delete process.env.REPORTING_DB_PASSWORD;
    delete process.env.API_DB_PASSWORD;
    assertApiLogin("app_api");
    await assertRuntimePool("app_api");
    await assertRuntimePool("app_public_report");
    assert.throws(() => getPrismaClient("app_worker"), /app_worker pool has no password/);
    assert.throws(() => getPrismaClient("app_reporting"), /app_reporting pool has no password/);

    const apiUser = await getPrismaClient("app_api").$queryRaw`
      SELECT current_user AS role
    `;
    assert.equal(apiUser[0]?.role, "app_api");
    await assert.rejects(() => getPrismaClient("app_api").$executeRawUnsafe("SET ROLE app_owner"));
    await assert.rejects(() =>
      getPrismaClient("app_api").$executeRawUnsafe("CREATE TABLE sec004_probe (id integer)"),
    );

    await assert.rejects(() =>
      getPrismaClient("app_public_report").user.findFirst({ select: { id: true } }),
    );
    await assert.rejects(() =>
      getPrismaClient("app_public_report").business.findFirst({ select: { id: true } }),
    );
    process.env.DB_USER = "app_public_report";
    process.env.DB_PASSWORD = fileValues.POSTGRES_PUBLIC_REPORT_PASSWORD || "";
    await assert.rejects(
      () =>
        withBusinessContext(verifiedBusinessId(absentBusinessId), async () => {
          return "unused";
        }),
      /app_public_report cannot set app\.business_id/,
    );
  });

  it("connects the worker pool as app_worker only", async () => {
    await closePrismaClients();
    useRole("app_worker");
    delete process.env.PUBLIC_REPORT_DB_PASSWORD;
    delete process.env.REPORTING_DB_PASSWORD;
    delete process.env.API_DB_PASSWORD;
    assertWorkerLogin("app_worker");
    await assertRuntimePool("app_worker");
    assert.throws(() => getPrismaClient("app_api"), /app_api pool has no password/);
    assert.throws(() => getPrismaClient("app_public_report"), /app_public_report pool has no password/);
    assert.throws(() => getPrismaClient("app_reporting"), /app_reporting pool has no password/);
    const workerUser = await getPrismaClient("app_worker").$queryRaw`
      SELECT current_user AS role
    `;
    assert.equal(workerUser[0]?.role, "app_worker");
    await assert.rejects(() => getPrismaClient("app_worker").$executeRawUnsafe("SET ROLE app_owner"));
    await assert.rejects(() =>
      getPrismaClient("app_worker").$executeRawUnsafe("CREATE TABLE sec004_probe (id integer)"),
    );
  });

  it("lets reporting select and rejects a change", async () => {
    await closePrismaClients();
    useRole("app_reporting");
    const seen = await withBusinessContext(verifiedBusinessId(absentBusinessId), async (tx) => {
      return tx.business.findMany({
        where: { id: absentBusinessId },
        select: { id: true },
      });
    });
    assert.deepEqual(seen, []);
    await assert.rejects(() =>
      withBusinessContext(verifiedBusinessId(absentBusinessId), async (tx) => {
        await tx.business.create({
          data: {
            id: absentBusinessId,
            legalName: "Role boundary",
            businessEmail: "sec004-boundary@example.test",
            timezone: "Australia/Adelaide",
            status: "ACTIVE",
          },
        });
      }),
    );
    await assert.rejects(() =>
      withBusinessContext(verifiedBusinessId(absentBusinessId), async (tx) => {
        await tx.business.updateMany({
          where: { id: absentBusinessId },
          data: { legalName: "Changed" },
        });
      }),
    );
    await assert.rejects(() =>
      withBusinessContext(verifiedBusinessId(absentBusinessId), async (tx) => {
        await tx.business.deleteMany({ where: { id: absentBusinessId } });
      }),
    );
  });

  it("uses app_migrator for Prisma and runs the session as app_owner", async () => {
    const connectionString = fileValues.DIRECT_DATABASE_URL || "";
    const username = roleFromUrl(connectionString);
    assert.equal(username, "app_migrator");
    const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
    try {
      await client.connect();
      const result = await client.query(
        "SELECT session_user AS session_user, current_user AS current_user",
      );
      assert.equal(result.rows[0]?.session_user, "app_migrator");
      assert.equal(result.rows[0]?.current_user, "app_owner");
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      if (text.includes(connectionString) || text.includes(passwordFrom(connectionString))) {
        throw new Error("The migration login could not be checked.");
      }
      throw error;
    } finally {
      await client.end().catch(() => {});
    }
  });
});

function serviceBlock(text, name, next) {
  const start = text.indexOf(`\n  ${name}:`);
  const end = text.indexOf(`\n  ${next}:`, start + 1);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  return text.slice(start, end);
}

function useRole(role) {
  const password = {
    app_api: fileValues.POSTGRES_API_PASSWORD || "",
    app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
    app_public_report: fileValues.POSTGRES_PUBLIC_REPORT_PASSWORD || "",
    app_reporting: fileValues.POSTGRES_REPORTING_PASSWORD || "",
  };
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = password[role] || "";
  delete process.env.DATABASE_URL;
}

function roleFromUrl(connectionString) {
  try {
    return decodeURIComponent(new URL(connectionString).username);
  } catch {
    return undefined;
  }
}

function passwordFrom(connectionString) {
  try {
    return decodeURIComponent(new URL(connectionString).password);
  } catch {
    return "";
  }
}

function readEnvFile(path) {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}
