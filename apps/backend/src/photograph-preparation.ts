/**
 * Reject a decoded photograph whose pixel count is above the server limit.
 * The exact limit is accepted. The dimensions come from the browser, and no file is stored.
 */
export function acceptDecodedImage(
  width: unknown,
  height: unknown,
  maxPixels: number,
): { outcome: "accepted" } | { error: "pixels" } {
  if (!wholePixelCount(width) || !wholePixelCount(height)) return { error: "pixels" };
  if (width > Math.floor(Number.MAX_SAFE_INTEGER / height)) return { error: "pixels" };
  if (width * height > maxPixels) return { error: "pixels" };
  return { outcome: "accepted" };
}

function wholePixelCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}
