const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

type SizedPhotograph = Extract<PhotographInspection, { mimeType: string }>;

export type PhotographInspection =
  | { mimeType: "image/jpeg" | "image/png" | "image/webp"; width: number; height: number }
  | { error: "format" | "size" | "pixels" };

/**
 * Read the photograph from its bytes.
 * The browser's file name and MIME type are not used.
 */
export function inspectPhotograph(
  bytes: Buffer,
  maxBytes: number,
  maxPixels: number,
): PhotographInspection {
  if (bytes.length < 1 || bytes.length > maxBytes) {
    return { error: "size" };
  }
  const size = pngSize(bytes) ?? jpegSize(bytes) ?? webpSize(bytes);
  if (size === null) {
    return { error: "format" };
  }
  if (
    size.width > maxPixels ||
    size.height > maxPixels ||
    !Number.isSafeInteger(size.width * size.height) ||
    size.width * size.height > maxPixels
  ) {
    return { error: "pixels" };
  }
  return size;
}

function pngSize(bytes: Buffer): SizedPhotograph | null {
  if (bytes.length < 24 || !pngSignature.every((value, index) => bytes[index] === value)) {
    return null;
  }
  if (bytes.toString("ascii", 12, 16) !== "IHDR") {
    return null;
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width < 1 || height < 1) {
    return null;
  }
  return { mimeType: "image/png", width, height };
}

function jpegSize(bytes: Buffer): SizedPhotograph | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return null;
    }
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) {
      return null;
    }
    const startOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (startOfFrame) {
      const height = bytes.readUInt16BE(offset + 5);
      const width = bytes.readUInt16BE(offset + 7);
      if (width < 1 || height < 1) {
        return null;
      }
      return { mimeType: "image/jpeg", width, height };
    }
    offset += 2 + length;
  }
  return null;
}

function webpSize(bytes: Buffer): SizedPhotograph | null {
  if (bytes.length < 30 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return width > 0 && height > 0 ? { mimeType: "image/webp", width, height } : null;
  }
  if (chunk === "VP8 ") {
    if ((bytes[20]! & 1) !== 0 || bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return null;
    }
    const width = bytes.readUInt16LE(26) & 0x3fff;
    const height = bytes.readUInt16LE(28) & 0x3fff;
    return width > 0 && height > 0 ? { mimeType: "image/webp", width, height } : null;
  }
  if (chunk === "VP8L" && bytes[20] === 0x2f) {
    const bits = bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { mimeType: "image/webp", width, height };
  }
  return null;
}
