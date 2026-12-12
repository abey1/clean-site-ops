export const VERIFICATION_RESEND_ACCOUNT_LIMIT = 5;
export const VERIFICATION_RESEND_ADDRESS_LIMIT = 20;
export const VERIFICATION_RESEND_WINDOW_MS = 60 * 60 * 1000;

const accountAttempts = new Map<string, number[]>();
const addressAttempts = new Map<string, number[]>();

/**
 * Count one verification resend inside the hour.
 * A request past either limit is refused and is not counted again.
 */
export function allowVerificationResend(
  userId: string,
  clientAddress: string,
  now: Date,
): boolean {
  const nowMs = now.getTime();
  const accountHits = recentHits(accountAttempts, userId, nowMs);
  const addressHits = recentHits(addressAttempts, clientAddress, nowMs);
  if (
    accountHits.length >= VERIFICATION_RESEND_ACCOUNT_LIMIT ||
    addressHits.length >= VERIFICATION_RESEND_ADDRESS_LIMIT
  ) {
    return false;
  }
  accountHits.push(nowMs);
  addressHits.push(nowMs);
  accountAttempts.set(userId, accountHits);
  addressAttempts.set(clientAddress, addressHits);
  return true;
}

export function resetVerificationResendRateLimit(): void {
  accountAttempts.clear();
  addressAttempts.clear();
}

function recentHits(store: Map<string, number[]>, key: string, nowMs: number): number[] {
  const kept = (store.get(key) ?? []).filter((stamp) => nowMs - stamp < VERIFICATION_RESEND_WINDOW_MS);
  if (kept.length === 0) {
    store.delete(key);
    return [];
  }
  store.set(key, kept);
  return kept;
}
