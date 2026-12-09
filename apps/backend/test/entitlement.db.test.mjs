import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);

const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);

useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");

const { closePrismaClients, verifiedBusinessId, withBusinessContext } = await import(
  "@cleaning-platform/database"
);
const { enforceSubscription } = await import("../dist/entitlement.js");

after(async () => {
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("subscription enforcement", { timeout: 20000 }, () => {
  it("reads only the verified business and keeps an inactive plan closed", async () => {
    const professionalId = randomUUID();
    const basicId = randomUUID();
    const pastDueId = randomUUID();
    const missingId = randomUUID();
    const created = [];
    try {
      await createSubscription(professionalId, { plan: "PROFESSIONAL", status: "active" });
      created.push(professionalId);
      await createSubscription(basicId, { plan: "BASIC", status: "active" });
      created.push(basicId);
      await createSubscription(pastDueId, { plan: "PROFESSIONAL", status: "past_due" });
      created.push(pastDueId);
      await createBusiness(missingId);
      created.push(missingId);

      await assertEnforcement(professionalId, basicId, pastDueId, missingId);

      await closePrismaClients();
      useRole("app_worker", fileValues.POSTGRES_WORKER_PASSWORD || "");
      await assertEnforcement(professionalId, basicId, pastDueId, missingId);
    } finally {
      await closePrismaClients();
      useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
      for (const id of [...created].reverse()) {
        await removeBusiness(id);
      }
      await closePrismaClients();
    }
  });
});

async function assertEnforcement(professionalId, basicId, pastDueId, missingId) {
  assert.deepEqual(await enforceSubscription(verifiedBusinessId(professionalId)), {
    operationalAccess: true,
    notificationCentre: true,
    push: true,
  });
  assert.deepEqual(await enforceSubscription(verifiedBusinessId(basicId)), {
    operationalAccess: true,
    notificationCentre: false,
    push: false,
  });
  assert.deepEqual(await enforceSubscription(verifiedBusinessId(pastDueId)), {
    operationalAccess: false,
    notificationCentre: false,
    push: false,
  });
  assert.deepEqual(await enforceSubscription(verifiedBusinessId(missingId)), {
    operationalAccess: false,
    notificationCentre: false,
    push: false,
  });

  const hidden = await withBusinessContext(verifiedBusinessId(professionalId), async (tx) => {
    return tx.subscription.findUnique({
      where: { businessId: basicId },
      select: { businessId: true },
    });
  });
  assert.equal(hidden, null);
}

async function createBusiness(id) {
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Entitlement test",
        businessEmail: `sub014-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
}

async function createSubscription(id, subscription) {
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Entitlement test",
        businessEmail: `sub014-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
    await tx.subscription.create({
      data: {
        businessId: id,
        plan: subscription.plan,
        status: subscription.status,
      },
    });
  });
}

async function removeBusiness(id) {
  if (!uuidPattern.test(id)) {
    throw new Error("Refusing to clean up an entitlement fixture without a UUID.");
  }
  try {
    await withBusinessContext(verifiedBusinessId(id), async (tx) => {
      await tx.subscription.deleteMany({ where: { businessId: id } });
      await tx.business.delete({ where: { id } });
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
        `DELETE FROM "Subscription" WHERE "businessId" = '${id}'; DELETE FROM "Business" WHERE id = '${id}';`,
      ],
      { stdio: "pipe" },
    );
  }
}

function useRole(role, password) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = password;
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
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      continue;
    }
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
