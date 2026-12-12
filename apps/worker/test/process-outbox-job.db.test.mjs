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
const rolePassword = {
  app_api: fileValues.POSTGRES_API_PASSWORD || "",
  app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
};
useRole("app_api");

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { enqueueOutboxEvent } = await import("@cleaning-platform/backend/outbox");
const { publishCommittedOutbox } = await import("../dist/outbox-publisher.js");
const { processOutboxJob } = await import("../dist/process-outbox-job.js");

const createdBusinesses = [];

after(async () => {
  useRole("app_worker");
  await getPrismaClient("app_worker").processedEvent.deleteMany({
    where: { handlerName: { startsWith: "sys002-" } },
  });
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

describe("one business job", { concurrency: 1, timeout: 30000 }, () => {
  it("runs the published job in that business and records it", async () => {
    const businessId = await createBusiness("North office");
    const otherId = await createBusiness("South office");
    const job = await publishJob(businessId, `sys002-${randomUUID()}`);
    const otherJob = await publishJob(otherId, `sys002-${randomUUID()}`);
    useRole("app_worker");
    const processed = await processOutboxJob(job, " sys002-read ", async (tx, scope) => {
      const own = await tx.business.findUnique({
        where: { id: scope.businessId },
        select: { legalName: true },
      });
      const other = await tx.business.findUnique({
        where: { id: otherId },
        select: { legalName: true },
      });
      return { businessId: scope.businessId, own: own?.legalName ?? null, other: other?.legalName ?? null };
    });
    assert.equal(processed.outcome, "processed");
    assert.equal(processed.value.businessId, businessId);
    assert.equal(processed.value.own, "North office");
    assert.equal(processed.value.other, null);
    const recorded = await getPrismaClient("app_worker").processedEvent.findMany({
      where: { handlerName: "sys002-read" },
      select: { id: true, eventId: true, handlerName: true },
    });
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0]?.id, processed.processedEventId);
    assert.equal(recorded[0]?.eventId, job.eventId);
    assert.equal(recorded[0]?.handlerName, "sys002-read");
    const otherRecorded = await getPrismaClient("app_worker").processedEvent.count({
      where: { eventId: otherJob.eventId },
    });
    assert.equal(otherRecorded, 0);
  });

  it("does not run a job for another business, an unpublished job, or another login", async () => {
    const businessId = await createBusiness("Held office");
    const otherId = await createBusiness("Other office");
    const published = await publishJob(businessId, `sys002-${randomUUID()}`);
    useRole("app_api");
    const pending = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return enqueueOutboxEvent(tx, {
        businessId,
        eventType: "sys002.pending",
        entityType: "Business",
        entityId: businessId,
        deduplicationKey: `sys002-${randomUUID()}`,
      });
    });
    useRole("app_worker");
    let ran = false;
    const crossed = await processOutboxJob(
      { eventId: published.eventId, businessId: otherId },
      "sys002-cross",
      async () => {
        ran = true;
        return "ran";
      },
    );
    const held = await processOutboxJob(pending, "sys002-held", async () => {
      ran = true;
      return "ran";
    });
    assert.equal(crossed.outcome, "skipped");
    assert.equal(held.outcome, "skipped");
    assert.equal(ran, false);
    useRole("app_api");
    await assert.rejects(
      () =>
        processOutboxJob(published, "sys002-api", async () => {
          ran = true;
          return "ran";
        }),
      /DB_USER must be app_worker/,
    );
    useRole("app_worker");
    await assert.rejects(
      () =>
        processOutboxJob(
          { eventId: published.eventId, businessId: randomUUID() },
          "sys002-missing",
          async () => {
            ran = true;
            return "ran";
          },
        ),
      /The trusted job business context was not set/,
    );
    await assert.rejects(
      () =>
        processOutboxJob(published, " ", async () => {
          ran = true;
          return "ran";
        }),
      /The outbox job is not valid/,
    );
    assert.equal(ran, false);
    const recorded = await getPrismaClient("app_worker").processedEvent.count({
      where: { eventId: { in: [published.eventId, pending.eventId] } },
    });
    assert.equal(recorded, 0);
  });

  it("does not record the job when the handler fails", async () => {
    const businessId = await createBusiness("Rollback office");
    const job = await publishJob(businessId, `sys002-${randomUUID()}`);
    useRole("app_worker");
    await assert.rejects(
      () =>
        processOutboxJob(job, "sys002-fail", async (tx) => {
          await tx.business.update({
            where: { id: businessId },
            data: { tradingName: "Changed office" },
          });
          throw new Error("handler failed");
        }),
      /handler failed/,
    );
    const business = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.business.findUnique({
        where: { id: businessId },
        select: { tradingName: true },
      });
    });
    assert.equal(business?.tradingName ?? null, null);
    const recorded = await getPrismaClient("app_worker").processedEvent.count({
      where: { eventId: job.eventId },
    });
    assert.equal(recorded, 0);
  });
});

async function publishJob(businessId, deduplicationKey) {
  useRole("app_api");
  const job = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return enqueueOutboxEvent(tx, {
      businessId,
      eventType: "sys002.job",
      entityType: "Business",
      entityId: businessId,
      deduplicationKey,
    });
  });
  useRole("app_worker");
  const published = await publishCommittedOutbox(job);
  assert.equal(published.outcome, "published");
  return job;
}

async function createBusiness(legalName) {
  useRole("app_api");
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName,
        businessEmail: `sys002-${id}@example.test`,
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
DELETE FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys002-%';
DELETE FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys002-%';
DELETE FROM "Business" WHERE "businessEmail" LIKE 'sys002-%@example.test';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys002-%') THEN
    RAISE EXCEPTION 'sys002 processed event remains';
  END IF;
  IF EXISTS (SELECT 1 FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys002-%') THEN
    RAISE EXCEPTION 'sys002 outbox remains';
  END IF;
  IF EXISTS (SELECT 1 FROM "Business" WHERE "businessEmail" LIKE 'sys002-%@example.test') THEN
    RAISE EXCEPTION 'sys002 business remains';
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
  process.env.DB_PASSWORD = rolePassword[role] || "";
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
