import { useEffect, useState } from "react";

import { shiftCountdown, type ShiftCountdown } from "./shift-countdown";

export function useShiftCountdown(input: {
  checkedInAt: string;
  expectedFinishAt: string;
  expectedDurationMinutes: number;
  serverNow?: string;
  active: boolean;
}): ShiftCountdown {
  const [offsetMs, setOffsetMs] = useState(() => clockOffset(input.serverNow));
  const [nowMs, setNowMs] = useState(() => Date.now() + clockOffset(input.serverNow));

  useEffect(() => {
    setOffsetMs(clockOffset(input.serverNow));
  }, [input.serverNow]);

  useEffect(() => {
    if (!input.active) return;
    const tick = () => setNowMs(Date.now() + offsetMs);
    tick();
    const timer = window.setInterval(tick, 1000);
    function onVisible() {
      if (document.visibilityState === "visible") tick();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", tick);
    };
  }, [input.active, offsetMs]);

  return shiftCountdown({
    checkedInAt: input.checkedInAt,
    expectedFinishAt: input.expectedFinishAt,
    expectedDurationMinutes: input.expectedDurationMinutes,
    nowMs,
  });
}

function clockOffset(serverNow: string | undefined): number {
  if (serverNow === undefined) return 0;
  const parsed = Date.parse(serverNow);
  if (!Number.isFinite(parsed)) return 0;
  return parsed - Date.now();
}
