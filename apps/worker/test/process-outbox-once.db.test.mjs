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
    where: { handlerName: { startsWith: "sys004-" } },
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

describe("one job effect", { concurrency: 1, timeout: 30000 }, () => {
  it("keeps the business change and the processed row together", async () => {
    const businessId = await createBusiness("Once office");
    const job = await publishJob(businessId);
    useRole("app_worker");
    let runs = 0;
    const first = await processOutboxJob(job, "sys004-once", async (tx) => {
      runs += 1;
      return markTradingName(tx, businessId, "Once");
    });
    assert.equal(first.outcome, "processed");
    assert.equal(first.value, "Once");
    const repeat = await processOutboxJob(job, "sys004-once", async (tx) => {
      runs += 1;
      return markTradingName(tx, businessId, "Twice");
    });
    assert.equal(repeat.outcome, "already-processed");
    assert.equal(repeat.processedEventId, first.processedEventId);
    assert.equal(runs, 1);
    assert.equal(await tradingName(businessId), "Once");
    const other = await processOutboxJob(job, "sys004-other", async (tx) => {
      return markTradingName(tx, businessId, "Other");
    });
    assert.equal(other.outcome, "processed");
    const otherRepeat = await processOutboxJob(job, "sys004-other", async () => "again");
    assert.equal(otherRepeat.outcome, "already-processed");
    assert.equal(otherRepeat.processedEventId, other.processedEventId);
    assert.equal(await tradingName(businessId), "Other");
    const recorded = await getPrismaClient("app_worker").processedEvent.findMany({
      where: { eventId: job.eventId },
      select: { handlerName: true },
      orderBy: { handlerName: "asc" },
    });
    assert.deepEqual(
      recorded.map((row) => row.handlerName),
      ["sys004-once", "sys004-other"],
    );
  });

  it("applies one effect when the same job is delivered twice together", async () => {
    const businessId = await createBusiness("Race office");
    const job = await publishJob(businessId);
    useRole("app_worker");
    let runs = 0;
    const results = await Promise.all([
      processOutboxJob(job, "sys004-race", async (tx) => {
        runs += 1;
        const current = await tx.business.findUnique({
          where: { id: businessId },
          select: { tradingName: true },
        });
        const next = `${current?.tradingName ?? ""}x`;
        await tx.business.update({
          where: { id: businessId },
          data: { tradingName: next },
        });
        return next;
      }),
      processOutboxJob(job, "sys004-race", async (tx) => {
        runs += 1;
        const current = await tx.business.findUnique({
          where: { id: businessId },
          select: { tradingName: true },
        });
        const next = `${current?.tradingName ?? ""}x`;
        await tx.business.update({
          where: { id: businessId },
          data: { tradingName: next },
        });
        return next;
      }),
    ]);
    const outcomes = results.map((result) => result.outcome).sort();
    assert.deepEqual(outcomes, ["already-processed", "processed"]);
    assert.equal(runs, 1);
    assert.equal(await tradingName(businessId), "x");
    const recorded = await getPrismaClient("app_worker").processedEvent.count({
      where: { eventId: job.eventId, handlerName: "sys004-race" },
    });
    assert.equal(recorded, 1);
  });

  it("does not record the job when the business change fails", async () => {
    const businessId = await createBusiness("Failed office");
    const job = await publishJob(businessId);
    useRole("app_worker");
    await assert.rejects(
      () =>
        processOutboxJob(job, "sys004-fail", async (tx) => {
          await markTradingName(tx, businessId, "Changed");
          throw new Error("handler failed");
        }),
      /handler failed/,
    );
    assert.equal(await tradingName(businessId), null);
    const recorded = await getPrismaClient("app_worker").processedEvent.count({
      where: { eventId: job.eventId },
    });
    assert.equal(recorded, 0);
    const waiting = await processOutboxJob(job, "sys004-fail", async (tx) => {
      return markTradingName(tx, businessId, "Too soon");
    });
    assert.equal(waiting.outcome, "skipped");
    assert.equal(await tradingName(businessId), null);
    const retried = await processOutboxJob(
      job,
      "sys004-fail",
      async (tx) => {
        return markTradingName(tx, businessId, "Recovered");
      },
      { now: new Date(Date.now() + 120_000) },
    );
    assert.equal(retried.outcome, "processed");
    assert.equal(await tradingName(businessId), "Recovered");
  });
});

async function markTradingName(tx, businessId, tradingName) {
  await tx.business.update({
    where: { id: businessId },
    data: { tradingName },
  });
  return tradingName;
}

async function tradingName(businessId) {
  useRole("app_worker");
  const business = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return tx.business.findUnique({
      where: { id: businessId },
      select: { tradingName: true },
    });
  });
  return business?.tradingName ?? null;
}

async function publishJob(businessId) {
  useRole("app_api");
  const job = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return enqueueOutboxEvent(tx, {
      businessId,
      eventType: "sys004.job",
      entityType: "Business",
      entityId: businessId,
      deduplicationKey: `sys004-${randomUUID()}`,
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
        businessEmail: `sys004-${id}@example.test`,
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
DELETE FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys004-%';
DELETE FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys004-%';
DELETE FROM "Business" WHERE "businessEmail" LIKE 'sys004-%@example.test';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys004-%') THEN
    RAISE EXCEPTION 'sys004 processed event remains';
  END IF;
  IF EXISTS (SELECT 1 FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys004-%') THEN
    RAISE EXCEPTION 'sys004 outbox remains';
  END IF;
  IF EXISTS (SELECT 1 FROM "Business" WHERE "businessEmail" LIKE 'sys004-%@example.test') THEN
    RAISE EXCEPTION 'sys004 business remains';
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
