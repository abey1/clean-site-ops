export const PUBLIC_REPORT_ATTEMPT_LIMIT = 4;
export const PUBLIC_REPORT_WINDOW_MS = 60 * 60 * 1000;

type AttemptKind = "submission" | "upload";

const attempts = new Map<string, number[]>();

/**
 * Count one public submission or upload attempt inside the hour.
 * The same site code and the same address each allow four attempts.
 * A refused attempt is not counted again.
 */
export function allowPublicReportAttempt(
  kind: AttemptKind,
  tokenHash: string,
  clientAddress: string,
  now: Date,
): boolean {
  const nowMs = now.getTime();
  const tokenKey = `${kind}:token:${tokenHash}`;
  const addressKey = `${kind}:address:${clientAddress}`;
  const tokenHits = recentHits(tokenKey, nowMs);
  const addressHits = recentHits(addressKey, nowMs);
  if (tokenHits.length >= PUBLIC_REPORT_ATTEMPT_LIMIT || addressHits.length >= PUBLIC_REPORT_ATTEMPT_LIMIT) {
    return false;
  }
  tokenHits.push(nowMs);
  addressHits.push(nowMs);
  attempts.set(tokenKey, tokenHits);
  attempts.set(addressKey, addressHits);
  return true;
}

export function resetPublicReportRateLimit(): void {
  attempts.clear();
}

function recentHits(key: string, nowMs: number): number[] {
  const kept = (attempts.get(key) ?? []).filter((stamp) => nowMs - stamp < PUBLIC_REPORT_WINDOW_MS);
  if (kept.length === 0) {
    attempts.delete(key);
    return [];
  }
  attempts.set(key, kept);
  return kept;
}
