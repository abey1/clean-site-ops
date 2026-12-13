/** Stored when a recoverable job fails. Provider text is not copied here. */
export const RETRY_ERROR = "The job could not be completed.";

const BASE_DELAYS_MS = [30_000, 60_000, 120_000, 240_000, 480_000, 900_000] as const;

/**
 * Wait before the next attempt. The wait doubles until it stays at 15 minutes.
 * Up to a quarter of that wait is added so retries do not line up.
 */
export function retryDelayMs(attemptCount: number, random: () => number = Math.random): number {
  const index = Math.min(Math.max(Math.floor(attemptCount), 1), BASE_DELAYS_MS.length) - 1;
  const base = BASE_DELAYS_MS[index] ?? 900_000;
  const unit = random();
  const fraction = unit < 0 ? 0 : unit > 1 ? 1 : unit;
  return base + Math.floor(fraction * 0.25 * base);
}

export function scheduledAttempt(
  attemptCount: number,
  now: Date,
  random: () => number = Math.random,
): Date {
  return new Date(now.getTime() + retryDelayMs(attemptCount, random));
}
