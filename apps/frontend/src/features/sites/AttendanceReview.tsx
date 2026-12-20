import { useEffect, useState } from "react";
import { AlertCircle, ClipboardList } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { ContextualAlert } from "../notifications/NotificationCentre";
import { shell } from "../../shell";

type ReviewRow = {
  id: string;
  siteId?: string;
  siteName: string;
  cleanerUserId?: string;
  cleanerName: string;
  cleanerEmail?: string;
  shiftName?: string | null;
  checkedInAt: string;
  checkedOutAt: string | null;
  expectedFinishAt?: string;
  expectedDurationMinutes: number;
  recordedDurationMinutes: number | null;
  reminderSentAt: string | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};

type ListError = "session" | "closed" | "unavailable";

const LIST_ERRORS: Record<ListError, string> = {
  session: "This session cannot show attendance. Sign in again.",
  closed: "This business cannot show attendance right now.",
  unavailable: "Attendance could not be loaded. Try again.",
};

export function AttendanceReview({
  sessionId,
  membershipId,
  cleanerUserId,
  detailed = false,
}: {
  sessionId: string;
  membershipId: string;
  cleanerUserId?: string;
  detailed?: boolean;
}) {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);
  const [siteFilter, setSiteFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  useEffect(() => {
    let cancelled = false;
    void requestReview(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setRows(null);
        return;
      }
      setError(null);
      setRows(result.attendance);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  const errorMessage = error === null ? null : LIST_ERRORS[error];
  const scoped = (rows ?? []).filter((row) => cleanerUserId === undefined || row.cleanerUserId === cleanerUserId);
  const sites = [...new Set(scoped.map((row) => row.siteName))].sort();
  const visible = scoped.filter((row) => {
    if (siteFilter !== "ALL" && row.siteName !== siteFilter) return false;
    const day = row.checkedInAt.slice(0, 10);
    if (fromDate !== "" && day < fromDate) return false;
    if (toDate !== "" && day > toDate) return false;
    return true;
  });

  return (
    <section className="flex flex-col gap-2" aria-busy={rows === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ClipboardList aria-hidden="true" className="size-4 shrink-0" />
        <span>Attendance</span>
      </p>
      <ContextualAlert sessionId={sessionId} membershipId={membershipId} code="ATTENDANCE_CHECKOUT_REMINDER" />
      {detailed && rows !== null ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
            Site
            <select
              aria-label="Attendance site"
              className="h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm"
              value={siteFilter}
              onChange={(event) => setSiteFilter(event.target.value)}
            >
              <option value="ALL">All sites</option>
              {sites.map((site) => (
                <option key={site} value={site}>{site}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
            From
            <input
              aria-label="Attendance from date"
              type="date"
              className="h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
            To
            <input
              aria-label="Attendance to date"
              type="date"
              className="h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </label>
        </div>
      ) : null}
      {rows === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading attendance…</p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {rows !== null && visible.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {cleanerUserId === undefined ? "No attendance is recorded for your sites." : "No attendance records for the selected period."}
        </p>
      ) : null}
      {rows !== null && visible.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {visible.map((row) => (
            <li key={row.id} className={detailed ? "rounded-[12px] border border-[#E2E8F0] bg-white p-3" : undefined}>
              <p role="status" className="text-sm text-muted-foreground">{describe(row, detailed)}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function describe(row: ReviewRow, detailed: boolean): string {
  const checkedOut = row.checkedOutAt === null ? "still checked in" : `out ${formatWhen(row.checkedOutAt)}`;
  const recorded = row.recordedDurationMinutes === null
    ? "recorded duration not set"
    : `recorded ${row.recordedDurationMinutes} minutes`;
  const reminder = row.reminderSentAt === null ? "reminder not sent" : `reminder sent ${formatWhen(row.reminderSentAt)}`;
  if (!detailed) {
    return `${row.siteName} · ${row.cleanerName} · in ${formatWhen(row.checkedInAt)} · ${checkedOut} · expected ${row.expectedDurationMinutes} minutes · ${recorded} · ${reminder}`;
  }
  const shift = row.shiftName === null || row.shiftName === undefined || row.shiftName === "" ? "Shift not recorded" : row.shiftName;
  const expectedFinish = row.expectedFinishAt === undefined ? "" : ` · expected finish ${formatWhen(row.expectedFinishAt)}`;
  const difference = row.recordedDurationMinutes === null
    ? ""
    : ` · ${row.recordedDurationMinutes - row.expectedDurationMinutes} minutes versus expected`;
  return `${row.siteName} · ${shift} · ${row.attendanceStatus === "CHECKED_IN" ? "Checked in" : "Checked out"} · in ${formatWhen(row.checkedInAt)} · ${checkedOut}${expectedFinish} · expected ${row.expectedDurationMinutes} minutes · ${recorded}${difference} · ${reminder}`;
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
}

async function requestReview(
  sessionId: string,
  membershipId: string,
): Promise<{ attendance: ReviewRow[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; attendance?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.attendance)) {
    const attendance = payload.attendance.filter(isReviewRow);
    if (attendance.length === payload.attendance.length) return { attendance };
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function isReviewRow(value: unknown): value is ReviewRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string"
    && typeof row.siteName === "string"
    && typeof row.cleanerName === "string"
    && typeof row.checkedInAt === "string"
    && (row.checkedOutAt === null || typeof row.checkedOutAt === "string")
    && typeof row.expectedDurationMinutes === "number"
    && (row.recordedDurationMinutes === null || typeof row.recordedDurationMinutes === "number")
    && (row.reminderSentAt === null || typeof row.reminderSentAt === "string")
    && (row.attendanceStatus === "CHECKED_IN" || row.attendanceStatus === "CHECKED_OUT");
}
