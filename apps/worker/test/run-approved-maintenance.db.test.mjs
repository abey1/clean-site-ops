import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [key, process.env[key]]),
);
const rolePassword = {
  app_api: fileValues.POSTGRES_API_PASSWORD || "",
  app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
};
useRole("app_api");

const { closePrismaClients, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { runApprovedMaintenance, publishedOutboxRetentionMs, processedEventRetentionMs } =
  await import("../dist/run-approved-maintenance.js");

const now = new Date("2026-12-13T03:00:00.000Z");
const limits = {
  pendingUploadSeconds: 86400,
  orphanBlobGraceSeconds: 86400,
  uploadAuthorisationSeconds: 600,
  downloadAuthorisationSeconds: 300,
};
const privateContainer = "cleaning-platform-private";

after(async () => {
  removeFixtures();
  const remaining = Number(adminValue(`SELECT count(*) FROM "Business" WHERE "businessEmail" LIKE 'sys006-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("approved maintenance", { concurrency: 1, timeout: 30000 }, () => {
  it("expires stale uploads, deletes orphan blobs, and keeps the retention windows", async () => {
    const businessId = await createBusiness("North office");
    const otherId = await createBusiness("South office");
    const authorisationAge = new Date(now.getTime() - limits.uploadAuthorisationSeconds * 1000);
    const insidePending = new Date(now.getTime() - (limits.pendingUploadSeconds - 1) * 1000);
    const pendingCutoff = new Date(now.getTime() - limits.pendingUploadSeconds * 1000);
    const insideGrace = new Date(now.getTime() - (limits.orphanBlobGraceSeconds - 1) * 1000);
    const graceCutoff = new Date(now.getTime() - limits.orphanBlobGraceSeconds * 1000);
    const recentOutbox = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
    const oldOutbox = new Date(now.getTime() - publishedOutboxRetentionMs - 24 * 60 * 60 * 1000);
    const recentProcessed = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
    const oldProcessed = new Date(now.getTime() - processedEventRetentionMs - 24 * 60 * 60 * 1000);

    const keptAuthorisation = addAttachment(businessId, "PENDING_UPLOAD", authorisationAge, now);
    const keptPending = addAttachment(businessId, "PENDING_UPLOAD", insidePending, now);
    const expiredPending = addAttachment(businessId, "PENDING_UPLOAD", new Date(pendingCutoff.getTime() - 1000), now);
    const available = addAttachment(businessId, "AVAILABLE", oldOutbox, oldOutbox);
    const recentFailed = addAttachment(businessId, "FAILED", oldOutbox, insideGrace);
    const pastGrace = new Date(graceCutoff.getTime() - 1000);
    const oldFailed = addAttachment(businessId, "FAILED", oldOutbox, pastGrace);
    const oldDeleted = addAttachment(businessId, "DELETED", oldOutbox, pastGrace, pastGrace);
    const otherPending = addAttachment(otherId, "PENDING_UPLOAD", pendingCutoff, pendingCutoff);
    addOutbox(businessId, "PUBLISHED", oldOutbox, "sys006-old-published");
    addOutbox(businessId, "PUBLISHED", recentOutbox, "sys006-recent-published");
    addOutbox(businessId, "PENDING", oldOutbox, "sys006-old-pending");
    addOutbox(null, "PUBLISHED", oldOutbox, "sys006-platform");
    addProcessed("sys006-old", oldProcessed);
    addProcessed("sys006-new", recentProcessed);
    const beforeRows = attachmentCount(businessId);
    const beforeUsers = Number(adminValue(`SELECT count(*) FROM "User"`));

    useRole("app_api");
    await assert.rejects(
      () => runApprovedMaintenance({ businessId, limits, blobs: store([]), now }),
      /DB_USER must be app_worker/,
    );
    useRole("app_worker");
    await assert.rejects(
      () =>
        runApprovedMaintenance({
          businessId,
          limits,
          blobs: { privateContainer: "  ", deleteObject: async () => {} },
          now,
        }),
      /private container/,
    );

    const deleted = [];
    const first = await runApprovedMaintenance({
      businessId,
      limits,
      blobs: store(deleted),
      now,
    });
    assert.equal(first.expiredUploads, 1);
    assert.equal(attachmentStatus(expiredPending.id), "FAILED");
    assert.equal(attachmentStatus(keptAuthorisation.id), "PENDING_UPLOAD");
    assert.equal(attachmentStatus(keptPending.id), "PENDING_UPLOAD");
    assert.equal(attachmentStatus(available.id), "AVAILABLE");
    assert.equal(attachmentStatus(otherPending.id), "PENDING_UPLOAD");
    assert.equal(attachmentCount(businessId), beforeRows);
    assert.equal(deleted.includes(available.storageKey), false);
    assert.equal(deleted.includes(keptAuthorisation.storageKey), false);
    assert.equal(deleted.includes(expiredPending.storageKey), false);
    assert.equal(deleted.includes(recentFailed.storageKey), false);
    assert.equal(deleted.includes(oldFailed.storageKey), true);
    assert.equal(deleted.includes(oldDeleted.storageKey), true);
    assert.equal(deleted.includes(oldDeleted.thumbnailStorageKey), true);
    assert.equal(outboxCount("sys006-old-published"), 0);
    assert.equal(outboxCount("sys006-recent-published"), 1);
    assert.equal(outboxCount("sys006-old-pending"), 1);
    assert.equal(outboxCount("sys006-platform"), 1);
    assert.equal(adminValue(`SELECT "businessId" IS NULL FROM "OutboxEvent" WHERE "deduplicationKey" = 'sys006-platform'`), "t");
    assert.equal(processedCount("sys006-old"), 0);
    assert.equal(processedCount("sys006-new"), 1);
    assert.equal(Number(adminValue(`SELECT count(*) FROM "User"`)), beforeUsers);

    const againDeleted = [];
    const second = await runApprovedMaintenance({
      businessId,
      limits,
      blobs: store(againDeleted),
      now,
    });
    assert.equal(second.expiredUploads, 0);
    assert.equal(second.deletedOutbox, 0);
    assert.equal(second.deletedProcessed, 0);
    assert.equal(againDeleted.includes(oldFailed.storageKey), true);
    assert.equal(againDeleted.includes(available.storageKey), false);
    assert.equal(attachmentStatus(available.id), "AVAILABLE");
    assert.equal(attachmentStatus(keptAuthorisation.id), "PENDING_UPLOAD");
  });
});

function store(deleted) {
  return {
    privateContainer,
    deleteObject: async (storageKey) => {
      deleted.push(storageKey);
    },
  };
}

function addAttachment(businessId, status, createdAt, updatedAt, deletedAt = null) {
  const id = randomUUID();
  const storageKey = `sys006-${id}`;
  const thumbnailStorageKey = status === "DELETED" ? `sys006-thumb-${id}` : null;
  const deletedSql = deletedAt === null ? "NULL" : `'${deletedAt.toISOString()}'`;
  const thumbSql = thumbnailStorageKey === null ? "NULL" : `'${thumbnailStorageKey}'`;
  adminValue(`INSERT INTO "Attachment" (id, "businessId", "entityType", "entityId", "storageKey", "thumbnailStorageKey", "mimeType", status, "createdAt", "updatedAt", "deletedAt") VALUES ('${id}', '${businessId}', 'PublicReport', '${randomUUID()}', '${storageKey}', ${thumbSql}, 'image/jpeg', '${status}', '${createdAt.toISOString()}', '${updatedAt.toISOString()}', ${deletedSql})`);
  return { id, storageKey, thumbnailStorageKey };
}

function addOutbox(businessId, status, publishedAt, deduplicationKey) {
  const id = randomUUID();
  const businessSql = businessId === null ? "NULL" : `'${businessId}'`;
  const publishedSql = status === "PENDING" ? "NULL" : `'${publishedAt.toISOString()}'`;
  adminValue(`INSERT INTO "OutboxEvent" (id, "businessId", "eventType", "entityType", "entityId", status, "deduplicationKey", "nextAttemptAt", "createdAt", "publishedAt", "updatedAt") VALUES ('${id}', ${businessSql}, 'sys006.maintenance', 'Attachment', '${randomUUID()}', '${status}', '${deduplicationKey}', '${publishedAt.toISOString()}', '${publishedAt.toISOString()}', ${publishedSql}, '${publishedAt.toISOString()}')`);
}

function addProcessed(handlerName, processedAt) {
  adminValue(`INSERT INTO "ProcessedEvent" (id, "eventId", "handlerName", "processedAt") VALUES ('${randomUUID()}', '${randomUUID()}', '${handlerName}', '${processedAt.toISOString()}')`);
}

async function createBusiness(legalName) {
  useRole("app_api");
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName,
        businessEmail: `sys006-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
  return id;
}

function attachmentStatus(id) {
  return adminValue(`SELECT status::text FROM "Attachment" WHERE id = '${id}'`);
}

function attachmentCount(businessId) {
  return Number(adminValue(`SELECT count(*) FROM "Attachment" WHERE "businessId" = '${businessId}'`));
}

function outboxCount(deduplicationKey) {
  return Number(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "deduplicationKey" = '${deduplicationKey}'`));
}

function processedCount(handlerName) {
  return Number(adminValue(`SELECT count(*) FROM "ProcessedEvent" WHERE "handlerName" = '${handlerName}'`));
}

function removeFixtures() {
  const sql = `
DELETE FROM "ProcessedEvent" WHERE "handlerName" LIKE 'sys006-%';
DELETE FROM "OutboxEvent" WHERE "deduplicationKey" LIKE 'sys006-%';
DELETE FROM "Attachment" WHERE "storageKey" LIKE 'sys006-%';
DELETE FROM "Business" WHERE "businessEmail" LIKE 'sys006-%@example.test';
`;
  execFileSync(
    "docker",
    ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  );
}

function adminValue(sql) {
  return execFileSync(
    "docker",
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql],
    { encoding: "utf8" },
  ).trim();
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
  const values = {};
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return values;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
