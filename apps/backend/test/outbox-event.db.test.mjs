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
useRole("app_api");

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { enqueueOutboxEvent } = await import("../dist/outbox-event.js");

const createdBusinesses = [];

after(async () => {
  useRole("app_api");
  for (const businessId of createdBusinesses) {
    try {
      await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        await tx.outboxEvent.deleteMany({ where: { businessId } });
        await tx.business.delete({ where: { id: businessId } });
      });
    } catch {
      removeFixtures();
    }
  }
  removeFixtures();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("outbox queue", { concurrency: 1, timeout: 30000 }, () => {
  it("inserts one row and keeps the same row for the same key", async () => {
    const businessId = await createBusiness();
    const entityId = randomUUID();
    const key = `sys001-${randomUUID()}`;
    const first = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      const queued = await enqueueOutboxEvent(tx, {
        businessId,
        eventType: " sys001.queued ",
        entityType: " Business ",
        entityId,
        deduplicationKey: `  ${key}  `,
        payload: { step: "queue" },
      });
      const again = await enqueueOutboxEvent(tx, {
        businessId,
        eventType: "sys001.other",
        entityType: "Business",
        entityId: randomUUID(),
        deduplicationKey: key,
      });
      return { queued, again };
    });
    assert.equal(first.queued.queued, true);
    assert.equal(first.again.queued, false);
    assert.equal(first.again.eventId, first.queued.eventId);
    assert.equal(first.queued.deduplicationKey, key);
    const stored = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.findMany({
        where: { businessId },
        select: {
          id: true,
          businessId: true,
          eventType: true,
          entityType: true,
          entityId: true,
          status: true,
          publishedAt: true,
          payload: true,
          deduplicationKey: true,
        },
      });
    });
    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.id, first.queued.eventId);
    assert.equal(stored[0]?.businessId, businessId);
    assert.equal(stored[0]?.eventType, "sys001.queued");
    assert.equal(stored[0]?.entityType, "Business");
    assert.equal(stored[0]?.entityId, entityId);
    assert.equal(stored[0]?.status, "PENDING");
    assert.equal(stored[0]?.publishedAt, null);
    assert.deepEqual(stored[0]?.payload, { step: "queue" });
  });

  it("rolls the outbox row back with the business transaction", async () => {
    const businessId = await createBusiness();
    const key = `sys001-${randomUUID()}`;
    await assert.rejects(
      () =>
        withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
          await enqueueOutboxEvent(tx, {
            businessId,
            eventType: "sys001.rollback",
            entityType: "Business",
            entityId: businessId,
            deduplicationKey: key,
          });
          throw new Error("rollback");
        }),
      /rollback/,
    );
    const count = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.count({ where: { deduplicationKey: key } });
    });
    assert.equal(count, 0);
  });

  it("rejects a queue write when the business context does not match", async () => {
    const businessId = await createBusiness();
    const otherId = randomUUID();
    const key = `sys001-${randomUUID()}`;
    await assert.rejects(
      () =>
        getPrismaClient("app_api").$transaction(async (tx) => {
          await enqueueOutboxEvent(tx, {
            businessId,
            eventType: "sys001.context",
            entityType: "Business",
            entityId: businessId,
            deduplicationKey: key,
          });
        }),
      /The outbox event business context was not set/,
    );
    await assert.rejects(
      () =>
        withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
          await enqueueOutboxEvent(tx, {
            businessId: otherId,
            eventType: "sys001.context",
            entityType: "Business",
            entityId: businessId,
            deduplicationKey: key,
          });
        }),
      /The outbox event business context was not set/,
    );
    await assert.rejects(
      () =>
        withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
          await enqueueOutboxEvent(tx, {
            businessId,
            eventType: " ",
            entityType: "Business",
            entityId: businessId,
            deduplicationKey: key,
          });
        }),
      /The outbox event is not valid/,
    );
    const count = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.count({ where: { businessId } });
    });
    assert.equal(count, 0);
  });
});

async function createBusiness() {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Queue office",
        businessEmail: `sys001-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
  createdBusinesses.push(id);
  return id;
}

function removeFixtures() {
  const sql = `
DELETE FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys001-%';
DELETE FROM "Business" WHERE "businessEmail" LIKE 'sys001-%@example.test';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys001-%') THEN
    RAISE EXCEPTION 'sys001 outbox remains';
  END IF;
  IF EXISTS (SELECT 1 FROM "Business" WHERE "businessEmail" LIKE 'sys001-%@example.test') THEN
    RAISE EXCEPTION 'sys001 business remains';
  END IF;
END $$;
`;
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  );
}

function useRole(role) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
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
