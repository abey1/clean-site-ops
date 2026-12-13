import { assertProcessLogin } from "./process-login.js";
import { openTrustedBusiness } from "./trusted-business.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dayMs = 24 * 60 * 60 * 1000;

export const publishedOutboxRetentionMs = 30 * dayMs;
export const processedEventRetentionMs = 90 * dayMs;

export type MaintenanceLimits = {
  pendingUploadSeconds: number;
  orphanBlobGraceSeconds: number;
  uploadAuthorisationSeconds: number;
  downloadAuthorisationSeconds: number;
};

export type PrivateBlobStore = {
  privateContainer: string;
  deleteObject: (storageKey: string) => Promise<void>;
};

export type MaintenanceResult = {
  expiredUploads: number;
  deletedBlobs: number;
  deletedOutbox: number;
  deletedProcessed: number;
};

/**
 * Run one business's approved maintenance as app_worker.
 * A pending upload expires after the pending window, not after the shorter upload authorisation.
 * An orphan blob is removed only after the grace period, and only from the private container.
 * Published outbox rows stay 30 days. Processed identifiers stay at least 90 days.
 * Rows with a null business id are not claimed here.
 */
export async function runApprovedMaintenance(input: {
  businessId: string;
  limits: MaintenanceLimits;
  blobs: PrivateBlobStore;
  now?: Date;
}): Promise<MaintenanceResult> {
  assertProcessLogin("app_worker");
  if (!uuidPattern.test(input.businessId)) {
    throw new Error("The maintenance business is not valid.");
  }
  assertLimit(input.limits.pendingUploadSeconds, "PENDING_UPLOAD_SECONDS");
  assertLimit(input.limits.orphanBlobGraceSeconds, "ORPHAN_BLOB_GRACE_SECONDS");
  assertLimit(input.limits.uploadAuthorisationSeconds, "UPLOAD_AUTHORISATION_SECONDS");
  assertLimit(input.limits.downloadAuthorisationSeconds, "DOWNLOAD_AUTHORISATION_SECONDS");
  if (input.blobs.privateContainer.trim() === "") {
    throw new Error("Maintenance can delete blobs only from the private container.");
  }
  const now = input.now ?? new Date();
  const pendingCutoff = new Date(now.getTime() - input.limits.pendingUploadSeconds * 1000);
  const orphanCutoff = new Date(now.getTime() - input.limits.orphanBlobGraceSeconds * 1000);
  const outboxCutoff = new Date(now.getTime() - publishedOutboxRetentionMs);
  const processedCutoff = new Date(now.getTime() - processedEventRetentionMs);
  const prepared = await openTrustedBusiness(input.businessId, async (tx) => {
    const session = await tx.$queryRaw<Array<{ role: string }>>`
      SELECT current_user AS role
    `;
    if (session[0]?.role !== "app_worker") {
      throw new Error("DB_USER must be app_worker");
    }
    const expired = await tx.attachment.updateMany({
      where: {
        businessId: input.businessId,
        status: "PENDING_UPLOAD",
        createdAt: { lte: pendingCutoff },
      },
      data: { status: "FAILED" },
    });
    const orphans = await tx.attachment.findMany({
      where: {
        businessId: input.businessId,
        OR: [
          { status: "FAILED", updatedAt: { lte: orphanCutoff } },
          {
            status: "DELETED",
            OR: [
              { deletedAt: { lte: orphanCutoff } },
              { deletedAt: null, updatedAt: { lte: orphanCutoff } },
            ],
          },
        ],
      },
      select: { storageKey: true, thumbnailStorageKey: true },
    });
    const outbox = await tx.outboxEvent.deleteMany({
      where: {
        businessId: input.businessId,
        status: "PUBLISHED",
        publishedAt: { lte: outboxCutoff, not: null },
      },
    });
    const processed = await tx.processedEvent.deleteMany({
      where: { processedAt: { lte: processedCutoff } },
    });
    return {
      expiredUploads: expired.count,
      deletedOutbox: outbox.count,
      deletedProcessed: processed.count,
      storageKeys: orphanKeys(orphans),
    };
  });
  let deletedBlobs = 0;
  for (const storageKey of prepared.storageKeys) {
    await input.blobs.deleteObject(storageKey);
    deletedBlobs += 1;
  }
  return {
    expiredUploads: prepared.expiredUploads,
    deletedBlobs,
    deletedOutbox: prepared.deletedOutbox,
    deletedProcessed: prepared.deletedProcessed,
  };
}

function orphanKeys(
  rows: Array<{ storageKey: string; thumbnailStorageKey: string | null }>,
): string[] {
  const keys: string[] = [];
  for (const row of rows) {
    keys.push(row.storageKey);
    if (row.thumbnailStorageKey !== null && row.thumbnailStorageKey !== "") {
      keys.push(row.thumbnailStorageKey);
    }
  }
  return keys;
}

function assertLimit(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive whole number.`);
  }
}
