import { useEffect, useState } from "react";
import { AlertCircle, ClipboardList } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { ContextualAlert } from "../notifications/NotificationCentre";
import { shell } from "../../shell";

type ReviewRow = {
  id: string;
  siteName: string;
  cleanerName: string;
  checkedInAt: string;
  checkedOutAt: string | null;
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
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);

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

  return (
    <section className="flex flex-col gap-2" aria-busy={rows === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ClipboardList aria-hidden="true" className="size-4 shrink-0" />
        <span>Attendance</span>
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
        <p role="status" className="text-sm text-muted-foreground">No attendance is recorded for your sites.</p>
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

function describe(row: ReviewRow): string {
  const checkedOut = row.checkedOutAt === null ? "still checked in" : `out ${formatWhen(row.checkedOutAt)}`;
  const recorded = row.recordedDurationMinutes === null
    ? "recorded duration not set"
    : `recorded ${row.recordedDurationMinutes} minutes`;
  const reminder = row.reminderSentAt === null ? "reminder not sent" : `reminder sent ${formatWhen(row.reminderSentAt)}`;
  return `${row.siteName} · ${row.cleanerName} · in ${formatWhen(row.checkedInAt)} · ${checkedOut} · expected ${row.expectedDurationMinutes} minutes · ${recorded} · ${reminder}`;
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
