import { useEffect, useState } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileWarning,
  LogIn,
  LogOut,
  MessageSquare,
  Package,
  ScanQrCode,
  Shield,
  Wrench,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import type { WorkspaceSection } from "../shell/RoleWorkspace";
import {
  requestAssignedReportCount,
  requestAssignedShifts,
  requestAttendanceHistory,
  requestCheckOut,
  requestInspectionActionCount,
  type CompletedAttendance,
  type HistoryRow,
} from "./attendance-api";
import { nextEligibleShift, type UpcomingAssignment } from "./next-shift";
import { formatDurationMinutes } from "./shift-countdown";
import { UpcomingShiftCard } from "./UpcomingShiftCard";
import { useShiftCountdown } from "./use-shift-countdown";

export function CleanerHome({
  firstName,
  sessionId,
  membershipId,
  refreshKey,
  onSection,
  onScan,
  onCheckedOut,
  scannerAvailable,
}: {
  firstName: string;
  sessionId: string;
  membershipId: string;
  refreshKey: number;
  onSection: (section: WorkspaceSection) => void;
  onScan: () => void;
  onCheckedOut: (attendance: CompletedAttendance) => void;
  scannerAvailable: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<HistoryRow | null>(null);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<UpcomingAssignment[]>([]);
  const [reportCount, setReportCount] = useState<number | null>(null);
  const [inspectionCount, setInspectionCount] = useState<number | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const upcoming = nextEligibleShift(assignments, new Date());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      requestAttendanceHistory(sessionId, membershipId),
      requestAssignedShifts(sessionId, membershipId),
      requestAssignedReportCount(sessionId, membershipId),
      requestInspectionActionCount(sessionId, membershipId),
    ]).then(([history, shifts, reports, inspections]) => {
      if (cancelled) return;
      if ("error" in history) {
        setError("Attendance could not be loaded. Try again.");
        setOpen(null);
      } else {
        setError(null);
        setServerNow(history.serverNow);
        setOpen(history.attendance.find((row) => row.attendanceStatus === "CHECKED_IN") ?? null);
      }
      setAssignments("error" in shifts ? [] : shifts.assignments);
      setReportCount(reports);
      setInspectionCount(inspections);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey]);

  async function checkOut() {
    if (checkingOut || open === null) return;
    setCheckingOut(true);
    setError(null);
    const result = await requestCheckOut(sessionId, membershipId);
    setCheckingOut(false);
    if ("error" in result) {
      setError(result.error === "none" ? "You are not checked in." : "Check-out could not be saved. A connection is required. Try again.");
      return;
    }
    onCheckedOut(result.attendance);
  }

  if (loading) {
    return <p role="status" className="text-sm text-[#64748B]">Loading your shift…</p>;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A]">
          {hello}, {firstName}!
        </h1>
        <p className="text-sm text-[#64748B]">{today}</p>
      </div>
      {error !== null ? <AnnouncementBanner variant="error" title="Attendance needs attention" description={error} /> : null}
      {open !== null ? (
        <ActiveShiftCard
          attendance={open}
          {...(serverNow === null ? {} : { serverNow })}
          checkingOut={checkingOut}
          onOpenSite={() => onSection("sites")}
          onCheckOut={() => void checkOut()}
        />
      ) : (
        <div className="rounded-[18px] border border-[#E2E8F0] bg-white p-4">
          <p className="text-sm font-semibold text-[#0F172A]">Not checked in</p>
          <p className="mt-1 text-sm text-[#64748B]">
            {scannerAvailable
              ? "Scan the site QR code when you arrive to start your shift."
              : "Enter the printed site code on My sites when you arrive to start your shift."}
          </p>
          {upcoming !== null ? (
            <p className="mt-2 text-sm text-[#334155]">
              Next: {upcoming.siteName} ({upcoming.siteCode}) · {upcoming.shiftName}
            </p>
          ) : null}
          <button
            type="button"
            className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#009E60] text-[15px] font-semibold text-white"
            onClick={onScan}
          >
            {scannerAvailable ? <ScanQrCode aria-hidden="true" className="size-5" /> : <LogIn aria-hidden="true" className="size-5" />}
            {scannerAvailable ? "Scan site QR code" : "Enter site code"}
          </button>
        </div>
      )}
      <TaskRow
        icon={FileWarning}
        label={`Assigned cleaning reports (${reportCount ?? "…"})`}
        onClick={() => onSection("reports")}
      />
      <TaskRow
        icon={Shield}
        label={`Inspection actions (${inspectionCount ?? "…"})`}
        onClick={() => onSection("inspections")}
      />
      <div className="grid grid-cols-2 gap-3">
        <QuickTile icon={Package} label="Request supplies" onClick={() => onSection("supplies")} />
        <QuickTile icon={Wrench} label="Report a fault" onClick={() => onSection("equipment")} />
        <QuickTile icon={ClipboardList} label="Inspections" onClick={() => onSection("inspections")} />
        <QuickTile icon={MessageSquare} label="Messages" onClick={() => onSection("messages")} />
      </div>
      <UpcomingShiftCard shift={upcoming} onOpen={() => onSection("sites")} />
    </div>
  );
}

function ActiveShiftCard({
  attendance,
  serverNow,
  checkingOut,
  onOpenSite,
  onCheckOut,
}: {
  attendance: HistoryRow;
  serverNow?: string;
  checkingOut: boolean;
  onOpenSite: () => void;
  onCheckOut: () => void;
}) {
  const countdown = useShiftCountdown({
    checkedInAt: attendance.checkedInAt,
    expectedFinishAt: attendance.expectedFinishAt,
    expectedDurationMinutes: attendance.expectedDurationMinutes,
    ...(serverNow === undefined ? {} : { serverNow }),
    active: true,
  });
  return (
    <article className="rounded-[18px] border border-[#86DDB4] bg-[#F0FDF7] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#047857]">
        <CheckCircle2 aria-hidden="true" className="size-5" />
        Checked in
      </p>
      <button type="button" className="mt-3 flex w-full items-center gap-2 text-left" onClick={onOpenSite}>
        <Building2 aria-hidden="true" className="size-5 text-[#047857]" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#0F172A]">
          {attendance.siteName}
          {attendance.siteCode === "" ? "" : ` (${attendance.siteCode})`}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 text-[#94A3B8]" />
      </button>
      {attendance.shiftName !== null ? <p className="mt-1 text-xs text-[#64748B]">{attendance.shiftName}</p> : null}
      <p className="mt-3 text-center text-[32px] font-bold tracking-tight text-[#047857] tabular-nums" aria-live="off">
        {countdown.label}
      </p>
      {countdown.overtimeLabel !== null ? (
        <p className="text-center text-sm font-medium text-[#047857]">{countdown.overtimeLabel}</p>
      ) : null}
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#D1FAE5]">
        <div className="h-full rounded-full bg-[#009E60]" style={{ width: `${countdown.progressPercent}%` }} />
      </div>
      <p className="mt-1 text-right text-xs font-medium text-[#047857]">{countdown.progressPercent}%</p>
      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#BBF7D0] pt-3 text-sm">
        <div>
          <p className="flex items-center gap-1 text-xs text-[#64748B]">
            <LogOut aria-hidden="true" className="size-3.5 rotate-180" />
            Checked in
          </p>
          <p className="font-medium text-[#0F172A]">{formatWhen(attendance.checkedInAt, attendance.timezone)}</p>
        </div>
        <div>
          <p className="flex items-center gap-1 text-xs text-[#64748B]">
            <CalendarClock aria-hidden="true" className="size-3.5" />
            Expected finish
          </p>
          <p className="font-medium text-[#0F172A]">{formatWhen(attendance.expectedFinishAt, attendance.timezone)}</p>
          <p className="text-xs text-[#64748B]">{attendance.expectedDurationMinutes} minutes</p>
        </div>
      </div>
      <button
        type="button"
        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#009E60] text-[15px] font-semibold text-white disabled:bg-[#86DDB4]"
        disabled={checkingOut}
        onClick={onCheckOut}
      >
        <LogOut aria-hidden="true" className="size-5" />
        {checkingOut ? "Checking out…" : "Check out"}
      </button>
    </article>
  );
}

function TaskRow({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof FileWarning;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="flex min-h-12 w-full items-center gap-3 rounded-[16px] border border-[#E2E8F0] bg-white px-4 py-3 text-left" onClick={onClick}>
      <Icon aria-hidden="true" className="size-5 text-[#047857]" />
      <span className="min-w-0 flex-1 text-sm font-medium text-[#0F172A]">{label}</span>
      <ChevronRight aria-hidden="true" className="size-5 text-[#94A3B8]" />
    </button>
  );
}

function QuickTile({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Package;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-[16px] border border-[#E2E8F0] bg-white px-3 py-4 text-sm font-medium text-[#0F172A]"
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="size-6 text-[#047857]" />
      {label}
    </button>
  );
}

function formatWhen(value: string, timezone: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", { timeZone: timezone, hour: "numeric", minute: "2-digit" });
}

export { formatDurationMinutes };
