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
const { recordDeliveryRetry } = await import("../dist/record-job-retry.js");
const { publishCommittedOutbox, resetOutboxDelivery, setOutboxDelivery } = await import(
  "../dist/outbox-publisher.js"
);
const { processOutboxJob } = await import("../dist/process-outbox-job.js");
const { RETRY_ERROR, retryDelayMs } = await import("../dist/retry-schedule.js");

const createdBusinesses = [];

after(async () => {
  resetOutboxDelivery();
  useRole("app_worker");
  await getPrismaClient("app_worker").processedEvent.deleteMany({
    where: { handlerName: { startsWith: "sys003-" } },
  });
  removeFixtures();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("recoverable job retry", { concurrency: 1, timeout: 30000 }, () => {
  it("bounds the wait and adds jitter", () => {
    assert.equal(retryDelayMs(1, () => 0), 30_000);
    assert.equal(retryDelayMs(2, () => 0), 60_000);
    assert.equal(retryDelayMs(3, () => 0), 120_000);
    assert.equal(retryDelayMs(4, () => 0), 240_000);
    assert.equal(retryDelayMs(5, () => 0), 480_000);
    assert.equal(retryDelayMs(6, () => 0), 900_000);
    assert.equal(retryDelayMs(9, () => 0), 900_000);
    assert.equal(retryDelayMs(1, () => 1), 37_500);
  });

  it("stores a sanitized error and waits before the job runs again", async () => {
    const businessId = await createBusiness("Retry office");
    const job = await publishJob(businessId, `sys003-${randomUUID()}`);
    const now = new Date(Date.now() + 60_000);
    useRole("app_worker");
    let runs = 0;
    await assert.rejects(
      () =>
        processOutboxJob(
          job,
          "sys003-fail",
          async (tx) => {
            runs += 1;
            await tx.business.update({
              where: { id: businessId },
              data: { tradingName: "Changed office" },
            });
            throw new Error("sk_test_secret payload");
          },
          { now, random: () => 0 },
        ),
      /sk_test_secret payload/,
    );
    const failed = await jobRow(businessId, job.eventId);
    assert.equal(failed.attemptCount, 1);
    assert.equal(failed.lastError, RETRY_ERROR);
    assert.equal(failed.lastError.includes("sk_"), false);
    assert.equal(failed.status, "PUBLISHED");
    assert.equal(failed.nextAttemptAt.getTime(), now.getTime() + 30_000);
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

    const early = await processOutboxJob(
      job,
      "sys003-fail",
      async () => {
        runs += 1;
        return "ran";
      },
      { now, random: () => 0 },
    );
    assert.equal(early.outcome, "skipped");
    assert.equal(runs, 1);

    const processed = await processOutboxJob(
      job,
      "sys003-fail",
      async () => {
        runs += 1;
        return "ran";
      },
      { now: new Date(now.getTime() + 30_000), random: () => 0 },
    );
    assert.equal(processed.outcome, "processed");
    assert.equal(runs, 2);
    const stored = await jobRow(businessId, job.eventId);
    assert.equal(stored.attemptCount, 1);
    assert.equal(stored.lastError, null);
    assert.equal(
      await getPrismaClient("app_worker").processedEvent.count({ where: { eventId: job.eventId } }),
      1,
    );
  });

  it("stores the same safe error on a pending delivery", async () => {
    const businessId = await createBusiness("Delivery office");
    const otherId = await createBusiness("Other delivery office");
    const deliveryId = await createDelivery(businessId);
    const otherDeliveryId = await createDelivery(otherId);
    useRole("app_worker");
    const recorded = await recordDeliveryRetry({ businessId, deliveryId });
    assert.equal(recorded, "recorded");
    const again = await recordDeliveryRetry({ businessId, deliveryId });
    assert.equal(again, "recorded");
    const stored = await deliveryRow(businessId, deliveryId);
    assert.equal(stored.attemptCount, 2);
    assert.equal(stored.lastError, RETRY_ERROR);
    assert.equal(stored.deliveryStatus, "PENDING");
    assert.equal(stored.sentAt, null);
    const hidden = await recordDeliveryRetry({ businessId: otherId, deliveryId });
    assert.equal(hidden, "missing");
    assert.equal((await deliveryRow(businessId, deliveryId)).attemptCount, 2);
    const crossed = await recordDeliveryRetry({ businessId, deliveryId: otherDeliveryId });
    assert.equal(crossed, "missing");
    assert.equal((await deliveryRow(otherId, otherDeliveryId)).attemptCount, 0);

    useRole("app_api");
    await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      await tx.notificationDelivery.update({
        where: { id: deliveryId },
        data: { deliveryStatus: "ACCEPTED" },
      });
    });
    useRole("app_worker");
    const accepted = await recordDeliveryRetry({ businessId, deliveryId });
    assert.equal(accepted, "missing");
    const finalRow = await deliveryRow(businessId, deliveryId);
    assert.equal(finalRow.attemptCount, 2);
    assert.equal(finalRow.deliveryStatus, "ACCEPTED");
  });
});

async function publishJob(businessId, deduplicationKey) {
  useRole("app_api");
  const job = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return enqueueOutboxEvent(tx, {
      businessId,
      eventType: "sys003.job",
      entityType: "Business",
      entityId: businessId,
      deduplicationKey,
    });
  });
  useRole("app_worker");
  setOutboxDelivery(() => {});
  const published = await publishCommittedOutbox(job);
  assert.equal(published.outcome, "published");
  return job;
}

async function createDelivery(businessId) {
  useRole("app_api");
  const user = await getPrismaClient("app_api").user.create({
    data: {
      name: "Ada Owner",
      email: `sys003-${randomUUID()}@example.test`,
      accountStatus: "ACTIVE",
    },
    select: { id: true },
  });
  const type = await getPrismaClient("app_api").notificationType.create({
    data: {
      code: `sys003-${randomUUID()}`,
      name: "Retry notice",
      classification: "OPTIONAL",
      titleTemplate: "Notice",
      messageTemplate: "Notice",
      defaultInAppEnabled: true,
      defaultPushEnabled: false,
      defaultEmailEnabled: false,
      isActive: true,
    },
    select: { id: true },
  });
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.userRole.create({
      data: { userId: user.id, businessId, role: "BUSINESS_OWNER" },
    });
    const notification = await tx.notification.create({
      data: {
        businessId,
        notificationTypeId: type.id,
        recipientUserId: user.id,
        title: "Notice",
        message: "Notice",
      },
      select: { id: true },
    });
    const delivery = await tx.notificationDelivery.create({
      data: { notificationId: notification.id, channel: "IN_APP" },
      select: { id: true },
    });
    return delivery.id;
  });
}

function jobRow(businessId, eventId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const row = await tx.outboxEvent.findUnique({
      where: { id: eventId },
      select: { status: true, attemptCount: true, lastError: true, nextAttemptAt: true },
    });
    if (row === null) {
      throw new Error("The outbox job was not found.");
    }
    return row;
  });
}

function deliveryRow(businessId, deliveryId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const row = await tx.notificationDelivery.findUnique({
      where: { id: deliveryId },
      select: { attemptCount: true, lastError: true, deliveryStatus: true, sentAt: true },
    });
    if (row === null) {
      throw new Error("The delivery was not found.");
    }
    return row;
  });
}

async function createBusiness(legalName) {
  useRole("app_api");
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName,
        businessEmail: `sys003-${id}@example.test`,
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
DELETE FROM "UserRole" WHERE "businessId" IN (
  SELECT id FROM "Business" WHERE "businessEmail" LIKE 'sys003-%@example.test'
);
DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (
  SELECT id FROM "Notification" WHERE title = 'Notice' AND message = 'Notice' AND "businessId" IN (
    SELECT id FROM "Business" WHERE "businessEmail" LIKE 'sys003-%@example.test'
  )
);
DELETE FROM "Notification" WHERE "businessId" IN (
  SELECT id FROM "Business" WHERE "businessEmail" LIKE 'sys003-%@example.test'
);
DELETE FROM "NotificationType" WHERE code LIKE 'sys003-%';
DELETE FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys003-%';
DELETE FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys003-%';
DELETE FROM "Business" WHERE "businessEmail" LIKE 'sys003-%@example.test';
DELETE FROM "User" WHERE email LIKE 'sys003-%@example.test';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE email LIKE 'sys003-%@example.test') THEN
    RAISE EXCEPTION 'sys003 user remains';
  END IF;
  IF EXISTS (SELECT 1 FROM "Business" WHERE "businessEmail" LIKE 'sys003-%@example.test') THEN
    RAISE EXCEPTION 'sys003 business remains';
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
