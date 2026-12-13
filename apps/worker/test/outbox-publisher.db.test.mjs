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

const { closePrismaClients, verifiedBusinessId, withBusinessContext } = await import(
  "@cleaning-platform/database"
);
const { enqueueOutboxEvent } = await import("@cleaning-platform/backend/outbox");
const { publishCommittedOutbox, resetOutboxDelivery, setOutboxDelivery } = await import(
  "../dist/outbox-publisher.js"
);

const createdBusinesses = [];

after(async () => {
  resetOutboxDelivery();
  useRole("app_worker");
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

describe("outbox publisher", { concurrency: 1, timeout: 30000 }, () => {
  it("forwards a committed event and does not send it again", async () => {
    const businessId = await createBusiness("North office");
    const otherId = await createBusiness("South office");
    const key = `sys001-${randomUUID()}`;
    const sent = [];
    setOutboxDelivery((message) => {
      sent.push(message);
    });
    useRole("app_api");
    const job = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return enqueueOutboxEvent(tx, {
        businessId,
        eventType: "sys001.forward",
        entityType: "Business",
        entityId: businessId,
        deduplicationKey: key,
        payload: { step: "forward" },
      });
    });
    useRole("app_worker");
    const published = await publishCommittedOutbox(job);
    assert.equal(published.outcome, "published");
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.eventId, job.eventId);
    assert.equal(sent[0]?.businessId, businessId);
    assert.equal(sent[0]?.deduplicationKey, key);
    assert.equal(sent[0]?.eventType, "sys001.forward");
    assert.deepEqual(sent[0]?.payload, { step: "forward" });
    const stored = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.findUnique({
        where: { id: job.eventId },
        select: { status: true, publishedAt: true, attemptCount: true },
      });
    });
    assert.equal(stored?.status, "PUBLISHED");
    assert.notEqual(stored?.publishedAt, null);
    assert.equal(stored?.attemptCount, 0);
    const again = await publishCommittedOutbox(job);
    assert.equal(again.outcome, "already-published");
    assert.equal(sent.length, 1);
    const hidden = await withBusinessContext(verifiedBusinessId(otherId), async (tx) => {
      return tx.outboxEvent.findUnique({ where: { id: job.eventId }, select: { id: true } });
    });
    assert.equal(hidden, null);
    const repeat = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return enqueueOutboxEvent(tx, {
        businessId,
        eventType: "sys001.forward",
        entityType: "Business",
        entityId: businessId,
        deduplicationKey: key,
      });
    });
    assert.equal(repeat.queued, false);
    assert.equal(repeat.eventId, job.eventId);
    const count = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.count({ where: { businessId } });
    });
    assert.equal(count, 1);
  });

  it("leaves the row unpublished when the handoff fails", async () => {
    const businessId = await createBusiness("Retry office");
    const key = `sys001-${randomUUID()}`;
    useRole("app_api");
    const job = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return enqueueOutboxEvent(tx, {
        businessId,
        eventType: "sys001.retry",
        entityType: "Business",
        entityId: businessId,
        deduplicationKey: key,
      });
    });
    useRole("app_worker");
    setOutboxDelivery(() => {
      throw new Error("publisher down");
    });
    const failedAt = new Date(Date.now() + 60_000);
    const failed = await publishCommittedOutbox(job, { now: failedAt, random: () => 0 });
    assert.equal(failed.outcome, "unpublished");
    const pending = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.findUnique({
        where: { id: job.eventId },
        select: { status: true, publishedAt: true, attemptCount: true, lastError: true, nextAttemptAt: true },
      });
    });
    assert.equal(pending?.status, "PENDING");
    assert.equal(pending?.publishedAt, null);
    assert.equal(pending?.attemptCount, 1);
    assert.equal(pending?.lastError, "The job could not be completed.");
    assert.equal(pending?.nextAttemptAt.getTime(), failedAt.getTime() + 30_000);
    const early = await publishCommittedOutbox(job, { now: failedAt });
    assert.equal(early.outcome, "unpublished");
    const sent = [];
    setOutboxDelivery((message) => {
      sent.push(message.eventId);
    });
    const published = await publishCommittedOutbox(job, {
      now: new Date(failedAt.getTime() + 30_000),
    });
    assert.equal(published.outcome, "published");
    assert.deepEqual(sent, [job.eventId]);
    const stored = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.findUnique({
        where: { id: job.eventId },
        select: { status: true, attemptCount: true, lastError: true },
      });
    });
    assert.equal(stored?.status, "PUBLISHED");
    assert.equal(stored?.attemptCount, 1);
    assert.equal(stored?.lastError, null);
  });

  it("does not forward a rolled-back row or another business row", async () => {
    const businessId = await createBusiness("Rollback office");
    const otherId = await createBusiness("Other office");
    const key = `sys001-${randomUUID()}`;
    let sent = 0;
    setOutboxDelivery(() => {
      sent += 1;
    });
    useRole("app_api");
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
    const queued = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return enqueueOutboxEvent(tx, {
        businessId,
        eventType: "sys001.held",
        entityType: "Business",
        entityId: businessId,
        deduplicationKey: `sys001-${randomUUID()}`,
      });
    });
    useRole("app_worker");
    const missing = await publishCommittedOutbox({ eventId: randomUUID(), businessId });
    assert.equal(missing.outcome, "unpublished");
    const crossed = await publishCommittedOutbox({ eventId: queued.eventId, businessId: otherId });
    assert.equal(crossed.outcome, "unpublished");
    await assert.rejects(
      () => publishCommittedOutbox({ eventId: queued.eventId, businessId: randomUUID() }),
      /The trusted job business context was not set/,
    );
    assert.equal(sent, 0);
    const stillPending = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.findUnique({
        where: { id: queued.eventId },
        select: { status: true },
      });
    });
    assert.equal(stillPending?.status, "PENDING");
    const rolledBack = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.outboxEvent.count({ where: { deduplicationKey: key } });
    });
    assert.equal(rolledBack, 0);
  });
});

async function createBusiness(legalName) {
  useRole("app_api");
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName,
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
