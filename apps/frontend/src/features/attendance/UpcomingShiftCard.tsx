import { CalendarDays, ChevronRight } from "lucide-react";

import type { UpcomingShift } from "./next-shift";

export function UpcomingShiftCard({
  shift,
  onOpen,
}: {
  shift: UpcomingShift | null;
  onOpen: () => void;
}) {
  if (shift === null) {
    return (
      <p role="status" className="rounded-[16px] border border-[#E2E8F0] bg-white px-4 py-3 text-sm text-[#64748B]">
        No upcoming shifts scheduled.
      </p>
    );
  }
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 rounded-[16px] border border-[#E2E8F0] bg-white px-4 py-3 text-left"
      onClick={onOpen}
    >
      <span className="inline-flex size-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857]">
        <CalendarDays aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[#0F172A]">Next shift</span>
        <span className="block truncate text-sm text-[#334155]">
          {shift.siteName} ({shift.siteCode})
        </span>
        <span className="block text-xs text-[#64748B]">
          {shift.shiftName} · {shift.dateLabel} · {shift.startLabel} – {shift.finishLabel} ({shift.durationMinutes} min)
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 text-[#94A3B8]" />
    </button>
  );
}
