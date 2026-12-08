import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  closePrismaClients,
  getPrismaClient,
  probeDatabase,
  withBusinessContext,
  verifiedBusinessId,
} from "../dist/index.js";

const envKeys = [
  "DATABASE_URL",
  "DATABASE_POOL_MAX",
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "API_DB_PASSWORD",
  "WORKER_DB_PASSWORD",
  "PUBLIC_REPORT_DB_PASSWORD",
  "REPORTING_DB_PASSWORD",
];

const saved = new Map(envKeys.map((key) => [key, process.env[key]]));

function restoreEnv() {
  for (const [key, value] of saved) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function clearEnv() {
  for (const key of envKeys) {
    delete process.env[key];
  }
}

function useServer() {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = "5432";
  process.env.DB_NAME = "cleaning_platform";
}

afterEach(async () => {
  await closePrismaClients();
  restoreEnv();
});

describe("runtime pools", () => {
  it("reuses one client for a role and keeps the other roles separate", () => {
    clearEnv();
    useServer();
    process.env.DB_USER = "app_api";
    process.env.DB_PASSWORD = "api-password";
    process.env.WORKER_DB_PASSWORD = "worker-password";
    process.env.PUBLIC_REPORT_DB_PASSWORD = "public-password";
    process.env.REPORTING_DB_PASSWORD = "reporting-password";

    const api = getPrismaClient("app_api");
    assert.equal(getPrismaClient(), api);
    assert.equal(getPrismaClient("app_api"), api);
    assert.notEqual(getPrismaClient("app_worker"), api);
    assert.notEqual(getPrismaClient("app_public_report"), api);
    assert.notEqual(getPrismaClient("app_reporting"), api);
    assert.notEqual(getPrismaClient("app_worker"), getPrismaClient("app_public_report"));
  });

  it("does not reuse the API URL for another role", () => {
    clearEnv();
    process.env.DATABASE_URL =
      "postgresql://app_api:secret-value@127.0.0.1:5432/cleaning_platform";
    assert.throws(
      () => getPrismaClient("app_public_report"),
      (error) => {
        assert.equal(error instanceof Error, true);
        assert.match(error.message, /app_public_report pool has no password/);
        assert.equal(error.message.includes("secret-value"), false);
        return true;
      },
    );
  });

  it("rejects a bootstrap administrator URL without repeating its password", () => {
    clearEnv();
    process.env.DATABASE_URL =
      "postgresql://cleaning_platform_admin:secret-value@127.0.0.1:5432/cleaning_platform";
    assert.throws(
      () => getPrismaClient(),
      (error) => {
        assert.equal(error instanceof Error, true);
        assert.match(error.message, /app_api, app_worker, app_public_report, or app_reporting/);
        assert.equal(error.message.includes("secret-value"), false);
        return true;
      },
    );
  });

  it("reports a failed database probe without the password", { timeout: 15000 }, async () => {
    clearEnv();
    process.env.DB_HOST = "127.0.0.1";
    process.env.DB_PORT = "1";
    process.env.DB_NAME = "cleaning_platform";
    process.env.DB_USER = "app_api";
    process.env.DB_PASSWORD = "secret-value";
    await assert.rejects(
      () => probeDatabase("app_api"),
      (error) => {
        assert.equal(error instanceof Error, true);
        assert.equal(error.message, "The database health probe failed.");
        assert.equal(error.message.includes("secret-value"), false);
        return true;
      },
    );
  });

  it("does not let the public-report login set business context", async () => {
    clearEnv();
    useServer();
    process.env.DB_USER = "app_public_report";
    process.env.DB_PASSWORD = "public-password";
    await assert.rejects(
      () =>
        withBusinessContext(
          verifiedBusinessId("11111111-1111-4111-8111-111111111111"),
          async () => "unused",
        ),
      /app_public_report cannot set app\.business_id/,
    );
  });
});
