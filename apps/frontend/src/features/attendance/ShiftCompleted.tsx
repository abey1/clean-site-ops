import { useEffect, useState } from "react";
import { Building2, CalendarClock, CheckCircle2, ChevronRight, Clock, Home, LogIn, ScanQrCode, Timer } from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import type { CompletedAttendance } from "./attendance-api";
import { requestAssignedShifts } from "./attendance-api";
import { nextEligibleShift, type UpcomingShift } from "./next-shift";
import { formatDurationMinutes } from "./shift-countdown";
import { UpcomingShiftCard } from "./UpcomingShiftCard";

export function ShiftCompleted({
  attendance,
  sessionId,
  membershipId,
  onScan,
  onHome,
  onOpenSite,
  scannerAvailable,
}: {
  attendance: CompletedAttendance;
  sessionId: string;
  membershipId: string;
  onScan: () => void;
  onHome: () => void;
  onOpenSite: () => void;
  scannerAvailable: boolean;
}) {
  const [upcoming, setUpcoming] = useState<UpcomingShift | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void requestAssignedShifts(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      setUpcoming("error" in result ? null : nextEligibleShift(result.assignments, new Date()));
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <div className="text-center">
        <span className="mx-auto inline-flex size-16 items-center justify-center rounded-full bg-[#D1FAE5] text-[#047857]">
          <CheckCircle2 aria-hidden="true" className="size-9" />
        </span>
        <h1 className="mt-3 text-[26px] font-semibold text-[#0F172A]">Shift completed!</h1>
        <p className="text-sm text-[#64748B]">You have successfully checked out.</p>
      </div>
      <article className="rounded-[16px] border border-[#E2E8F0] bg-white p-4">
        <button type="button" className="flex w-full items-center gap-2 text-left" onClick={onOpenSite}>
          <Building2 aria-hidden="true" className="size-5 text-[#047857]" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#0F172A]">
            {attendance.siteName}
            {attendance.siteCode === "" ? "" : ` (${attendance.siteCode})`}
          </span>
          <ChevronRight aria-hidden="true" className="size-5 text-[#94A3B8]" />
        </button>
        <dl className="mt-3 divide-y divide-[#E2E8F0] text-sm">
          <SummaryRow icon={CalendarClock} label="Shift" value={attendance.shiftName ?? "Shift not recorded"} />
          <SummaryRow icon={Clock} label="Check-in time" value={formatWhen(attendance.checkedInAt)} />
          <SummaryRow icon={Clock} label="Check-out time" value={formatWhen(attendance.checkedOutAt)} />
          <SummaryRow icon={Timer} label="Expected duration" value={formatDurationMinutes(attendance.expectedDurationMinutes)} />
          <SummaryRow icon={Timer} label="Actual duration" value={formatDurationMinutes(attendance.recordedDurationMinutes)} emphasize />
        </dl>
      </article>
      <AnnouncementBanner variant="success" title="Attendance recorded" description="Your attendance has been recorded." />
      {upcoming === undefined ? (
        <p role="status" className="text-sm text-[#64748B]">Loading next shift…</p>
      ) : (
        <UpcomingShiftCard shift={upcoming} onOpen={onOpenSite} />
      )}
      <button
        type="button"
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#009E60] text-[15px] font-semibold text-white"
        onClick={onScan}
      >
        {scannerAvailable ? <ScanQrCode aria-hidden="true" className="size-5" /> : <LogIn aria-hidden="true" className="size-5" />}
        {scannerAvailable ? "Scan another site" : "Enter another site code"}
      </button>
      <button
        type="button"
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] border border-[#009E60] bg-white text-[15px] font-semibold text-[#047857]"
        onClick={onHome}
      >
        <Home aria-hidden="true" className="size-5" />
        Go to Home
      </button>
    </section>
  );
}

function SummaryRow({
  icon: Icon,
  label,
  value,
  emphasize = false,
}: {
  icon: typeof Clock;
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="flex items-center gap-2 text-[#64748B]">
        <Icon aria-hidden="true" className="size-4" />
        {label}
      </dt>
      <dd className={emphasize ? "font-semibold text-[#047857]" : "font-medium text-[#0F172A]"}>{value}</dd>
    </div>
  );
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
}
