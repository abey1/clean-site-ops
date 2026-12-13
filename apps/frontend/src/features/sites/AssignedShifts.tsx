import { useEffect, useState } from "react";
import { AlertCircle, CalendarClock } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";
import { CheckIn } from "./CheckIn";
import { CheckOut } from "./CheckOut";

type DayOfWeek = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";

type AssignedShift = {
  id: string;
  siteName: string;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  scheduleStatus: "ACTIVE" | "PAUSED" | "CANCELLED";
  startDate: string;
  endDate: string | null;
  assignmentStatus: "ACTIVE" | "PAUSED" | "ENDED";
};

type ListError = "session" | "closed" | "unavailable";

const LIST_ERRORS: Record<ListError, string> = {
  session: "This session cannot show shifts. Sign in again.",
  closed: "This business cannot show shifts right now.",
  unavailable: "Shifts could not be loaded. Try again.",
};

const DAY_LABELS: Record<DayOfWeek, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

const DAYS: DayOfWeek[] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

export function AssignedShifts({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [assignments, setAssignments] = useState<AssignedShift[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestAssignments(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setAssignments(null);
        return;
      }
      setError(null);
      setAssignments(result.assignments);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  const errorMessage = error === null ? null : LIST_ERRORS[error];

  return (
    <section className="flex flex-col gap-2" aria-busy={assignments === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
        <span>Your shifts</span>
      </p>
      {assignments === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading shifts…
        </p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <CheckIn sessionId={sessionId} membershipId={membershipId} />
      <CheckOut sessionId={sessionId} membershipId={membershipId} />
      {assignments !== null && assignments.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No shifts are assigned to you.
        </p>
      ) : null}
      {assignments !== null && assignments.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {assignments.map((assignment) => (
            <li key={assignment.id}>
              <p role="status" className="text-sm text-muted-foreground">
                {assignment.siteName} · {assignment.shiftName} ·{" "}
                {assignment.days.map((day) => DAY_LABELS[day]).join(", ")} ·{" "}
                {assignment.plannedStartTime ?? "time not set"} · {assignment.expectedDurationMinutes} minutes · from{" "}
                {assignment.effectiveFrom}
                {assignment.effectiveTo === null ? "" : ` to ${assignment.effectiveTo}`}
                {" · assigned from "}
                {assignment.startDate}
                {assignment.endDate === null ? "" : ` to ${assignment.endDate}`}
                {assignment.assignmentStatus === "ENDED" ? " · Ended" : ""}
                {assignment.scheduleStatus === "CANCELLED" ? " · Cancelled" : ""}
                {assignment.scheduleStatus === "PAUSED" ? " · Paused" : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

async function requestAssignments(
  sessionId: string,
  membershipId: string,
): Promise<{ assignments: AssignedShift[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; assignments?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; assignments?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.assignments)) {
    const assignments: AssignedShift[] = [];
    for (const item of body.assignments) {
      const assignment = readAssignment(item);
      if (assignment !== null) assignments.push(assignment);
    }
    return { assignments };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readAssignment(value: unknown): AssignedShift | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const days = readDays(record["days"]);
  const scheduleStatus = record["scheduleStatus"];
  const assignmentStatus = record["assignmentStatus"];
  if (
    typeof record["id"] !== "string" ||
    typeof record["siteName"] !== "string" ||
    typeof record["shiftName"] !== "string" ||
    (record["plannedStartTime"] !== null && typeof record["plannedStartTime"] !== "string") ||
    typeof record["expectedDurationMinutes"] !== "number" ||
    typeof record["effectiveFrom"] !== "string" ||
    (record["effectiveTo"] !== null && typeof record["effectiveTo"] !== "string") ||
    typeof record["startDate"] !== "string" ||
    (record["endDate"] !== null && typeof record["endDate"] !== "string") ||
    days === null ||
    (scheduleStatus !== "ACTIVE" && scheduleStatus !== "PAUSED" && scheduleStatus !== "CANCELLED") ||
    (assignmentStatus !== "ACTIVE" && assignmentStatus !== "PAUSED" && assignmentStatus !== "ENDED")
  ) {
    return null;
  }
  return {
    id: record["id"],
    siteName: record["siteName"],
    shiftName: record["shiftName"],
    days,
    plannedStartTime: record["plannedStartTime"],
    expectedDurationMinutes: record["expectedDurationMinutes"],
    effectiveFrom: record["effectiveFrom"],
    effectiveTo: record["effectiveTo"],
    scheduleStatus,
    startDate: record["startDate"],
    endDate: record["endDate"],
    assignmentStatus,
  };
}

function readDays(value: unknown): DayOfWeek[] | null {
  if (!Array.isArray(value)) return null;
  const selected: DayOfWeek[] = [];
  for (const day of value) {
    if (!DAYS.includes(day as DayOfWeek)) return null;
    selected.push(day as DayOfWeek);
  }
  return selected;
}
