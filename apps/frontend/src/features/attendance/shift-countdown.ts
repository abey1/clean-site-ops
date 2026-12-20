export type ShiftCountdown = {
  remainingMs: number;
  overtimeMs: number;
  elapsedMs: number;
  progressPercent: number;
  completed: boolean;
  label: string;
  overtimeLabel: string | null;
};

/** Recalculate remaining time from absolute timestamps so a refresh cannot reset the clock. */
export function shiftCountdown(input: {
  checkedInAt: string;
  expectedFinishAt: string;
  expectedDurationMinutes: number;
  nowMs: number;
}): ShiftCountdown {
  const checkedInMs = Date.parse(input.checkedInAt);
  const finishMs = Date.parse(input.expectedFinishAt);
  const durationMs = Math.max(0, input.expectedDurationMinutes) * 60_000;
  const elapsedMs = Number.isFinite(checkedInMs) ? Math.max(0, input.nowMs - checkedInMs) : 0;
  const remainingMs = Number.isFinite(finishMs) ? finishMs - input.nowMs : 0;
  const completed = remainingMs <= 0;
  const overtimeMs = completed ? Math.max(0, -remainingMs) : 0;
  const rawPercent = durationMs === 0 ? 100 : (elapsedMs / durationMs) * 100;
  const progressPercent = Math.min(100, Math.max(0, Math.round(rawPercent)));
  return {
    remainingMs: Math.max(0, remainingMs),
    overtimeMs,
    elapsedMs,
    progressPercent: completed ? 100 : progressPercent,
    completed,
    label: completed ? "Shift time completed" : `${formatClock(Math.max(0, remainingMs))} remaining`,
    overtimeLabel: completed ? `Overtime: ${formatClock(overtimeMs)}` : null,
  };
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} hour${hours === 1 ? "" : "s"} (${safe} min)`;
  return `${hours} hour${hours === 1 ? "" : "s"} ${rest} min`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
