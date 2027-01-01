import { useEffect, useState } from "react";
import { AlertCircle, History } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { ContextualAlert } from "../notifications/NotificationCentre";
import { shell } from "../../shell";

type HistoryRow = {
  id: string;
  siteId?: string;
  siteName: string;
  shiftName: string | null;
  checkedInAt: string;
  checkedOutAt: string | null;
  expectedDurationMinutes: number;
  recordedDurationMinutes: number | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};

type ListError = "session" | "closed" | "unavailable";

const LIST_ERRORS: Record<ListError, string> = {
  session: "This session cannot show attendance. Sign in again.",
  closed: "This business cannot show attendance right now.",
  unavailable: "Attendance could not be loaded. Try again.",
};

export function AttendanceHistory({
  sessionId,
  membershipId,
  siteId,
}: {
  sessionId: string;
  membershipId: string;
  siteId?: string | null;
}) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestHistory(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setRows(null);
        return;
      }
      setError(null);
      setRows(siteId ? result.attendance.filter((row) => row.siteId === siteId) : result.attendance);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, siteId]);

  const errorMessage = error === null ? null : LIST_ERRORS[error];

  return (
    <section className="flex flex-col gap-2" aria-busy={rows === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <History aria-hidden="true" className="size-4 shrink-0" />
        <span>Your attendance</span>
      </p>
      <ContextualAlert sessionId={sessionId} membershipId={membershipId} code="ATTENDANCE_CHECKOUT_REMINDER" />
      {rows === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading attendance…</p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {rows !== null && rows.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">You have no attendance yet.</p>
      ) : null}
      {rows !== null && rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id}>
              <p role="status" className="text-sm text-muted-foreground">{describe(row)}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function describe(row: HistoryRow): string {
  const shift = row.shiftName ?? "shift not recorded";
  const checkedOut = row.checkedOutAt === null ? "still checked in" : `out ${formatWhen(row.checkedOutAt)}`;
  const recorded = row.recordedDurationMinutes === null
    ? "recorded duration not set"
    : `recorded ${row.recordedDurationMinutes} minutes`;
  return `${row.siteName} · ${shift} · in ${formatWhen(row.checkedInAt)} · ${checkedOut} · expected ${row.expectedDurationMinutes} minutes · ${recorded}`;
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
}

async function requestHistory(
  sessionId: string,
  membershipId: string,
): Promise<{ attendance: HistoryRow[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/history`, {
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
    const attendance = payload.attendance.filter(isHistoryRow);
    if (attendance.length === payload.attendance.length) return { attendance };
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function isHistoryRow(value: unknown): value is HistoryRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string"
    && (row.siteId === undefined || typeof row.siteId === "string")
    && typeof row.siteName === "string"
    && (row.shiftName === null || typeof row.shiftName === "string")
    && typeof row.checkedInAt === "string"
    && (row.checkedOutAt === null || typeof row.checkedOutAt === "string")
    && typeof row.expectedDurationMinutes === "number"
    && (row.recordedDurationMinutes === null || typeof row.recordedDurationMinutes === "number")
    && (row.attendanceStatus === "CHECKED_IN" || row.attendanceStatus === "CHECKED_OUT");
}
