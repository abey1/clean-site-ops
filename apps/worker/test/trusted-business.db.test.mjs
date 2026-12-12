import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);
const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);
useRole("app_worker", fileValues.POSTGRES_WORKER_PASSWORD || "");

const { closePrismaClients, verifiedBusinessId, withBusinessContext } = await import(
  "@cleaning-platform/database"
);
const { openTrustedBusiness } = await import("../dist/trusted-business.js");

const createdBusinesses = [];

after(async () => {
  useRole("app_worker", fileValues.POSTGRES_WORKER_PASSWORD || "");
  for (const businessId of createdBusinesses) {
    try {
      await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        await tx.business.delete({ where: { id: businessId } });
      });
    } catch {
      execFileSync(
        "docker",
        [
          "exec",
          "cleaning-platform-postgres",
          "psql",
          "-U",
          "cleaning_platform_admin",
          "-d",
          "cleaning_platform",
          "-v",
          "ON_ERROR_STOP=1",
          "-c",
          `DELETE FROM "Business" WHERE id = '${businessId}';`,
        ],
        { stdio: "pipe" },
      );
    }
  }
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("trusted job business context", { timeout: 30000 }, () => {
  it("runs the job inside the business stored on the job", async () => {
    const businessId = await createBusiness();
    const legalName = await openTrustedBusiness(businessId, async (tx) => {
      const business = await tx.business.findUnique({
        where: { id: businessId },
        select: { legalName: true },
      });
      return business?.legalName ?? null;
    });
    assert.equal(legalName, "Worker office");
  });

  it("does not run the job when that business is not visible", async () => {
    let ran = false;
    await assert.rejects(
      () =>
        openTrustedBusiness(randomUUID(), async () => {
          ran = true;
          return "ran";
        }),
      /The trusted job business context was not set/,
    );
    assert.equal(ran, false);
    await assert.rejects(
      () => openTrustedBusiness("00000000-0000-0000-0000-000000000000", async () => "ran"),
      /non-nil UUID/,
    );
  });
});

async function createBusiness() {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Worker office",
        businessEmail: `sec002-worker-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
  createdBusinesses.push(id);
  return id;
}

function useRole(role, passwordValue) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = passwordValue;
  delete process.env.DATABASE_URL;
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
