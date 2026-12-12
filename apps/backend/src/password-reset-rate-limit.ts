export const PASSWORD_RESET_EMAIL_LIMIT = 5;
export const PASSWORD_RESET_ADDRESS_LIMIT = 20;
export const PASSWORD_RESET_WINDOW_MS = 60 * 60 * 1000;

const emailAttempts = new Map<string, number[]>();
const addressAttempts = new Map<string, number[]>();

/**
 * Count one reset request inside the hour.
 * A request past either limit is refused and is not counted again.
 */
export function allowPasswordResetAttempt(
  email: string,
  clientAddress: string,
  now: Date,
): boolean {
  const nowMs = now.getTime();
  const emailHits = recentHits(emailAttempts, email, nowMs);
  const addressHits = recentHits(addressAttempts, clientAddress, nowMs);
  if (
    emailHits.length >= PASSWORD_RESET_EMAIL_LIMIT ||
    addressHits.length >= PASSWORD_RESET_ADDRESS_LIMIT
  ) {
    return false;
  }
  emailHits.push(nowMs);
  addressHits.push(nowMs);
  emailAttempts.set(email, emailHits);
  addressAttempts.set(clientAddress, addressHits);
  return true;
}

export function resetPasswordResetRateLimit(): void {
  emailAttempts.clear();
  addressAttempts.clear();
}

function recentHits(store: Map<string, number[]>, key: string, nowMs: number): number[] {
  const kept = (store.get(key) ?? []).filter((stamp) => nowMs - stamp < PASSWORD_RESET_WINDOW_MS);
  if (kept.length === 0) {
    store.delete(key);
    return [];
  }
  store.set(key, kept);
  return kept;
}
