import sharp from "sharp";
import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { openBlobStore } from "./blob-store.js";
import { inspectPhotograph } from "./image-bytes.js";
import { readSharedLimits } from "./settings.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FinalisedAttachment =
  | { outcome: "available" }
  | { error: "attachment" | "missing" | "rejected" | "role" };

/**
 * Validate one uploaded photograph and write its WebP thumbnail.
 * The stored original is not recompressed. The row becomes available only after both writes succeed.
 */
export async function finaliseAttachment(input: {
  businessId: string;
  attachmentId: string;
}): Promise<FinalisedAttachment> {
  if (!uuidPattern.test(input.businessId) || !uuidPattern.test(input.attachmentId)) {
    return { error: "attachment" };
  }
  const limits = readSharedLimits();
  const located = await withBusinessContext(verifiedBusinessId(input.businessId), async (tx) => {
    const session = await tx.$queryRaw<Array<{ role: string }>>`SELECT current_user AS role`;
    if (session[0]?.role !== "app_worker") {
      return { ok: false as const, error: "role" as const };
    }
    const attachment = await tx.attachment.findFirst({
      where: { id: input.attachmentId, businessId: input.businessId, deletedAt: null },
      select: { id: true, status: true, storageKey: true },
    });
    if (attachment === null || attachment.status === "AVAILABLE") {
      return { ok: false as const, error: "attachment" as const };
    }
    return { ok: true as const, storageKey: attachment.storageKey };
  });
  if (!located.ok) {
    return { error: located.error };
  }
  const store = openBlobStore();
  const bytes = await store.read(located.storageKey);
  if (bytes === null) {
    return { error: "missing" };
  }
  const inspected = inspectPhotograph(bytes, limits.attachmentMaxBytes, limits.imageMaxDecodedPixels);
  if ("error" in inspected) {
    await markFailed(input.businessId, input.attachmentId);
    return { error: "rejected" };
  }
  let thumbnail: Buffer;
  try {
    thumbnail = await sharp(bytes, { limitInputPixels: limits.imageMaxDecodedPixels, failOn: "error" })
      .rotate()
      .resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 60 })
      .toBuffer();
  } catch {
    await markFailed(input.businessId, input.attachmentId);
    return { error: "rejected" };
  }
  const thumbnailKey = `businesses/${input.businessId}/attachments/${input.attachmentId}/thumbnail.webp`;
  await store.write(thumbnailKey, thumbnail, "image/webp");
  const unchanged = await store.read(located.storageKey);
  if (unchanged === null || !unchanged.equals(bytes)) {
    await markFailed(input.businessId, input.attachmentId);
    return { error: "rejected" };
  }
  await withBusinessContext(verifiedBusinessId(input.businessId), async (tx) => {
    const session = await tx.$queryRaw<Array<{ role: string }>>`SELECT current_user AS role`;
    if (session[0]?.role !== "app_worker") {
      throw new Error("DB_USER must be app_worker");
    }
    await tx.attachment.update({
      where: { id: input.attachmentId },
      data: {
        status: "AVAILABLE",
        mimeType: inspected.mimeType,
        fileSizeBytes: BigInt(bytes.length),
        thumbnailStorageKey: thumbnailKey,
        thumbnailMimeType: "image/webp",
        uploadedAt: new Date(),
      },
    });
  });
  return { outcome: "available" };
}

async function markFailed(businessId: string, attachmentId: string): Promise<void> {
  await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    await tx.attachment.updateMany({
      where: { id: attachmentId, businessId, status: { not: "AVAILABLE" } },
      data: { status: "FAILED" },
    });
  });
}
