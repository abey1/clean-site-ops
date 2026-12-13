export type PreparedPhotograph = {
  width: number;
  height: number;
  blob: Blob;
};

export type PreparePhotographResult =
  | { outcome: "prepared"; photograph: PreparedPhotograph }
  | { error: "pixels" | "large" | "prepare" | "unavailable" };

type PreparationLimits = {
  attachmentMaxBytes: number;
  imageOutputMaxEdgePx: number;
  imageOutputWebpQualityPercent: number;
  imageOutputWebpRetryQualityPercent: number;
};

/**
 * Prepare one photograph in the browser.
 * The result is a WebP image within the server's published limits.
 * The original camera file is not returned and is not uploaded.
 */
export async function preparePhotograph(file: File, apiBaseUrl: string): Promise<PreparePhotographResult> {
  const limits = await requestLimits(apiBaseUrl);
  if (limits === null) return { error: "unavailable" };
  const headerSize = await readImageSize(file);
  const checked = headerSize === null
    ? null
    : await requestDecodedSize(apiBaseUrl, headerSize.width, headerSize.height);
  if (checked === "pixels") return { error: "pixels" };
  if (checked === "unavailable") return { error: "unavailable" };
  let bitmap: ImageBitmap;
  try {
    bitmap = await decodePhotograph(file, headerSize, limits.imageOutputMaxEdgePx);
  } catch {
    return { error: "prepare" };
  }
  try {
    if (headerSize === null) {
      const decoded = await requestDecodedSize(apiBaseUrl, bitmap.width, bitmap.height);
      if (decoded === "pixels") return { error: "pixels" };
      if (decoded === "unavailable") return { error: "unavailable" };
    }
    const fitted = fittedSize(bitmap.width, bitmap.height, limits.imageOutputMaxEdgePx);
    const primary = await encodeWebp(bitmap, fitted, limits.imageOutputWebpQualityPercent / 100);
    if (primary === null) return { error: "prepare" };
    if (primary.size <= limits.attachmentMaxBytes) {
      return { outcome: "prepared", photograph: { width: fitted.width, height: fitted.height, blob: primary } };
    }
    const retry = await encodeWebp(bitmap, fitted, limits.imageOutputWebpRetryQualityPercent / 100);
    if (retry === null || retry.size > limits.attachmentMaxBytes) return { error: "large" };
    return { outcome: "prepared", photograph: { width: fitted.width, height: fitted.height, blob: retry } };
  } finally {
    bitmap.close();
  }
}

export function fittedSize(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function requestLimits(apiBaseUrl: string): Promise<PreparationLimits | null> {
  try {
    const response = await fetch(`${apiBaseUrl}/media/preparation`);
    if (!response.ok) return null;
    const payload = (await response.json()) as Partial<PreparationLimits>;
    if (!whole(payload.attachmentMaxBytes) || !whole(payload.imageOutputMaxEdgePx)) return null;
    if (!percent(payload.imageOutputWebpQualityPercent) || !percent(payload.imageOutputWebpRetryQualityPercent)) return null;
    return {
      attachmentMaxBytes: payload.attachmentMaxBytes,
      imageOutputMaxEdgePx: payload.imageOutputMaxEdgePx,
      imageOutputWebpQualityPercent: payload.imageOutputWebpQualityPercent,
      imageOutputWebpRetryQualityPercent: payload.imageOutputWebpRetryQualityPercent,
    };
  } catch {
    return null;
  }
}

async function requestDecodedSize(
  apiBaseUrl: string,
  width: number,
  height: number,
): Promise<"accepted" | "pixels" | "unavailable"> {
  try {
    const response = await fetch(`${apiBaseUrl}/media/decoded-size`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ width, height }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "accepted") return "accepted";
    if (payload.error === "pixels") return "pixels";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

async function decodePhotograph(
  file: File,
  headerSize: { width: number; height: number } | null,
  maxEdge: number,
): Promise<ImageBitmap> {
  const options: ImageBitmapOptions = { imageOrientation: "from-image" };
  if (headerSize !== null) {
    const fitted = fittedSize(headerSize.width, headerSize.height, maxEdge);
    if (fitted.width !== headerSize.width || fitted.height !== headerSize.height) {
      options.resizeWidth = fitted.width;
      options.resizeHeight = fitted.height;
      options.resizeQuality = "high";
    }
  }
  return createImageBitmap(file, options);
}

async function encodeWebp(
  bitmap: ImageBitmap,
  size: { width: number; height: number },
  quality: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), "image/webp", quality);
  });
  if (blob === null || blob.type !== "image/webp") return null;
  return blob;
}

async function readImageSize(file: File): Promise<{ width: number; height: number } | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return readPngSize(bytes) ?? readJpegSize(bytes) ?? readWebpSize(bytes);
}

function readPngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value)) return null;
  if (ascii(bytes, 12, 4) !== "IHDR") return null;
  const width = uint32(bytes, 16);
  const height = uint32(bytes, 20);
  if (width < 1 || height < 1) return null;
  return { width, height };
}

function readJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (length < 2) return null;
    if (marker >= 0xc0 && marker <= 0xc2) {
      const height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
      const width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0);
      if (width < 1 || height < 1) return null;
      return { width, height };
    }
    offset += 2 + length;
  }
  return null;
}

function readWebpSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP" || ascii(bytes, 12, 4) !== "VP8X") return null;
  if (bytes.length < 30) return null;
  const width = 1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16);
  const height = 1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16);
  if (width < 1 || height < 1) return null;
  return { width, height };
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function uint32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) * 16777216) + ((bytes[offset + 1] ?? 0) << 16) + ((bytes[offset + 2] ?? 0) << 8) + (bytes[offset + 3] ?? 0);
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function percent(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 100;
}
