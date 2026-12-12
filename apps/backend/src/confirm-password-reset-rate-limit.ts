export const PASSWORD_RESET_CONFIRM_TOKEN_LIMIT = 5;
export const PASSWORD_RESET_CONFIRM_ADDRESS_LIMIT = 20;
export const PASSWORD_RESET_CONFIRM_WINDOW_MS = 60 * 60 * 1000;

const tokenAttempts = new Map<string, number[]>();
const addressAttempts = new Map<string, number[]>();

/**
 * Count one reset confirmation inside the hour.
 * The key is the token hash, so the raw token is not kept here.
 * A request past either limit is refused and is not counted again.
 */
export function allowPasswordResetConfirm(
  tokenHash: string,
  clientAddress: string,
  now: Date,
): boolean {
  const nowMs = now.getTime();
  const tokenHits = recentHits(tokenAttempts, tokenHash, nowMs);
  const addressHits = recentHits(addressAttempts, clientAddress, nowMs);
  if (
    tokenHits.length >= PASSWORD_RESET_CONFIRM_TOKEN_LIMIT ||
    addressHits.length >= PASSWORD_RESET_CONFIRM_ADDRESS_LIMIT
  ) {
    return false;
  }
  tokenHits.push(nowMs);
  addressHits.push(nowMs);
  tokenAttempts.set(tokenHash, tokenHits);
  addressAttempts.set(clientAddress, addressHits);
  return true;
}

export function resetPasswordResetConfirmLimit(): void {
  tokenAttempts.clear();
  addressAttempts.clear();
}

function recentHits(store: Map<string, number[]>, key: string, nowMs: number): number[] {
  const kept = (store.get(key) ?? []).filter(
    (stamp) => nowMs - stamp < PASSWORD_RESET_CONFIRM_WINDOW_MS,
  );
  if (kept.length === 0) {
    store.delete(key);
    return [];
  }
  store.set(key, kept);
  return kept;
}
