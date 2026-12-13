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
const { publishCommittedOutbox, resetOutboxDelivery, setOutboxDelivery } = await import(
  "../dist/outbox-publisher.js"
);
const { processOutboxJob } = await import("../dist/process-outbox-job.js");
const { replayDeadLetter } = await import("../dist/replay-dead-letter.js");
const { PERMANENT_ERROR, RETRY_ERROR, retryDelayMs } = await import("../dist/retry-schedule.js");
const { PermanentJobFailure } = await import("../dist/retry-schedule.js");

after(async () => {
  resetOutboxDelivery();
  useRole("app_worker");
  await getPrismaClient("app_worker").processedEvent.deleteMany({
    where: { handlerName: { startsWith: "sys005-" } },
  });
  removeFixtures();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("dead letter jobs", { concurrency: 1, timeout: 30000 }, () => {
  it("stops the same outbox row after six recoverable publish failures", async () => {
    const businessId = await createBusiness("Exhausted office");
    const job = await queueJob(businessId, `sys005-${randomUUID()}`);
    let sends = 0;
    setOutboxDelivery(() => {
      sends += 1;
      throw new Error("sk_test_secret");
    });
    useRole("app_worker");
    let cursor = new Date(Date.now() + 60_000);
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const failed = await publishCommittedOutbox(job, { now: cursor, random: () => 0 });
      assert.equal(failed.outcome, "unpublished");
      const row = await jobRow(businessId, job.eventId);
      assert.equal(row.status, "PENDING");
      assert.equal(row.attemptCount, attempt);
      assert.equal(row.lastError, RETRY_ERROR);
      assert.equal(row.nextAttemptAt.getTime(), cursor.getTime() + retryDelayMs(attempt, () => 0));
      cursor = new Date(row.nextAttemptAt.getTime());
    }
    const stopped = await publishCommittedOutbox(job, { now: cursor, random: () => 0 });
    assert.equal(stopped.outcome, "unpublished");
    assert.equal(sends, 6);
    const failed = await jobRow(businessId, job.eventId);
    assert.equal(failed.id, job.eventId);
    assert.equal(failed.status, "FAILED");
    assert.equal(failed.attemptCount, 6);
    assert.equal(failed.lastError, RETRY_ERROR);
    assert.equal(failed.lastError.includes("sk_"), false);
    assert.equal(await jobCount(businessId), 1);
    const later = await publishCommittedOutbox(job, {
      now: new Date(cursor.getTime() + 86_400_000),
      random: () => 0,
    });
    assert.equal(later.outcome, "unpublished");
    assert.equal(sends, 6);
    assert.equal((await jobRow(businessId, job.eventId)).attemptCount, 6);

    const replayed = await replayDeadLetter(job, { now: cursor });
    assert.equal(replayed, "replayed");
    const ready = await jobRow(businessId, job.eventId);
    assert.equal(ready.id, job.eventId);
    assert.equal(ready.status, "PENDING");
    assert.equal(ready.attemptCount, 0);
    assert.equal(ready.lastError, null);
    assert.equal(ready.publishedAt, null);
    setOutboxDelivery(() => {
      sends += 1;
    });
    const published = await publishCommittedOutbox(job, { now: cursor });
    assert.equal(published.outcome, "published");
    assert.equal(sends, 7);
    const stored = await jobRow(businessId, job.eventId);
    assert.equal(stored.id, job.eventId);
    assert.equal(stored.status, "PUBLISHED");
    assert.equal(await jobCount(businessId), 1);
  });

  it("stops a permanent handler failure and replays that same id", async () => {
    const businessId = await createBusiness("Permanent office");
    const otherId = await createBusiness("Other office");
    const job = await publishJob(businessId, `sys005-${randomUUID()}`);
    useRole("app_worker");
    await assert.rejects(
      () =>
        processOutboxJob(job, "sys005-permanent", async (tx) => {
          await tx.business.update({
            where: { id: businessId },
            data: { tradingName: "Changed office" },
          });
          throw new PermanentJobFailure();
        }),
      /The job cannot be completed/,
    );
    const failed = await jobRow(businessId, job.eventId);
    assert.equal(failed.status, "FAILED");
    assert.equal(failed.attemptCount, 1);
    assert.equal(failed.lastError, PERMANENT_ERROR);
    assert.notEqual(failed.publishedAt, null);
    assert.equal(await tradingName(businessId), null);
    assert.equal(await processedCount(job.eventId), 0);
    const held = await processOutboxJob(job, "sys005-permanent", async () => "ran");
    assert.equal(held.outcome, "skipped");
    const hidden = await replayDeadLetter({ eventId: job.eventId, businessId: otherId });
    assert.equal(hidden, "missing");
    assert.equal((await jobRow(businessId, job.eventId)).status, "FAILED");

    const replayed = await replayDeadLetter(job);
    assert.equal(replayed, "replayed");
    const ready = await jobRow(businessId, job.eventId);
    assert.equal(ready.id, job.eventId);
    assert.equal(ready.status, "PUBLISHED");
    assert.equal(ready.attemptCount, 0);
    assert.equal(ready.lastError, null);
    const processed = await processOutboxJob(job, "sys005-permanent", async () => "ran");
    assert.equal(processed.outcome, "processed");
    assert.equal(await processedCount(job.eventId), 1);
    assert.equal(await jobCount(businessId), 1);
  });

  it("does not apply a replayed job that was already processed", async () => {
    const businessId = await createBusiness("Replay office");
    const job = await publishJob(businessId, `sys005-${randomUUID()}`);
    useRole("app_worker");
    const first = await processOutboxJob(job, "sys005-once", async (tx) => {
      await tx.business.update({
        where: { id: businessId },
        data: { tradingName: "Kept office" },
      });
      return "kept";
    });
    assert.equal(first.outcome, "processed");
    await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      await tx.outboxEvent.update({
        where: { id: job.eventId },
        data: { status: "FAILED", lastError: RETRY_ERROR, attemptCount: 6 },
      });
    });
    const replayed = await replayDeadLetter(job);
    assert.equal(replayed, "replayed");
    let ran = false;
    const again = await processOutboxJob(job, "sys005-once", async (tx) => {
      ran = true;
      await tx.business.update({
        where: { id: businessId },
        data: { tradingName: "Changed office" },
      });
      return "changed";
    });
    assert.equal(again.outcome, "already-processed");
    assert.equal(ran, false);
    assert.equal(await tradingName(businessId), "Kept office");
    assert.equal(await processedCount(job.eventId), 1);
    assert.equal((await jobRow(businessId, job.eventId)).id, job.eventId);
  });
});

async function queueJob(businessId, deduplicationKey) {
  useRole("app_api");
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return enqueueOutboxEvent(tx, {
      businessId,
      eventType: "sys005.job",
      entityType: "Business",
      entityId: businessId,
      deduplicationKey,
    });
  });
}

async function publishJob(businessId, deduplicationKey) {
  const job = await queueJob(businessId, deduplicationKey);
  useRole("app_worker");
  setOutboxDelivery(() => {});
  const published = await publishCommittedOutbox(job);
  assert.equal(published.outcome, "published");
  return job;
}

function jobRow(businessId, eventId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const row = await tx.outboxEvent.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        status: true,
        attemptCount: true,
        lastError: true,
        nextAttemptAt: true,
        publishedAt: true,
      },
    });
    if (row === null) {
      throw new Error("The outbox job was not found.");
    }
    return row;
  });
}

function jobCount(businessId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return tx.outboxEvent.count({ where: { businessId } });
  });
}

function tradingName(businessId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: { tradingName: true },
    });
    return business?.tradingName ?? null;
  });
}

function processedCount(eventId) {
  return getPrismaClient("app_worker").processedEvent.count({ where: { eventId } });
}

async function createBusiness(legalName) {
  useRole("app_api");
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName,
        businessEmail: `sys005-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
  return id;
}

function removeFixtures() {
  const sql = `
DELETE FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys005-%';
DELETE FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys005-%';
DELETE FROM "Business" WHERE "businessEmail" LIKE 'sys005-%@example.test';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Business" WHERE "businessEmail" LIKE 'sys005-%@example.test') THEN
    RAISE EXCEPTION 'sys005 business remains';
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
