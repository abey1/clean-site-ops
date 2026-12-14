import { useEffect, useState } from "react";
import { AlertCircle, ClipboardList } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";

type Assignment = { id: string; siteName: string; shiftName: string; status: "ACTIVE" | "PAUSED" | "ENDED"; startDate: string };
type Attendance = { id: string; siteName: string; status: "CHECKED_IN" | "CHECKED_OUT" };
type Supply = { id: string; siteName: string; status: "SUBMITTED" | "UNDER_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "DECLINED" };
type Inspection = { id: string; siteName: string; itemLabel: string };
type Report = { id: string; siteName: string; status: "RECEIVED" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED_INVALID" };
type Work = {
  assignments: Assignment[];
  attendance: Attendance[];
  supplyRequests: Supply[];
  inspectionResponses: Inspection[];
  publicReports: Report[];
};
type WorkError = "session" | "closed" | "unavailable";

const WORK_ERRORS: Record<WorkError, string> = {
  session: "This session cannot show your work. Sign in again.",
  closed: "This business cannot show your work right now.",
  unavailable: "Your work could not be loaded. Try again.",
};

const ASSIGNMENT_STATUS = { ACTIVE: "Active", PAUSED: "Paused", ENDED: "Ended" } as const;
const ATTENDANCE_STATUS = { CHECKED_IN: "Checked in", CHECKED_OUT: "Checked out" } as const;
const SUPPLY_STATUS = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved",
  DECLINED: "Declined",
} as const;
const REPORT_STATUS = {
  RECEIVED: "Received",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  DISMISSED_INVALID: "Dismissed",
} as const;

export function CleanerWork({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [work, setWork] = useState<Work | null>(null);
  const [error, setError] = useState<WorkError | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestWork(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setWork(null);
        return;
      }
      setError(null);
      setWork(result.work);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  const errorMessage = error === null ? null : WORK_ERRORS[error];

  return (
    <section className="flex flex-col gap-2" aria-busy={work === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ClipboardList aria-hidden="true" className="size-4 shrink-0" />
        <span>Your work</span>
      </p>
      {work === null && error === null ? <p role="status" className="text-sm text-muted-foreground">Loading your work…</p> : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {work !== null ? (
        <>
          <WorkList title="Assignments" empty="No assignments." lines={work.assignments.map((row) => ({ id: row.id, text: `${row.siteName}. ${row.shiftName}. ${ASSIGNMENT_STATUS[row.status]}.` }))} />
          <WorkList title="Attendance" empty="No attendance." lines={work.attendance.map((row) => ({ id: row.id, text: `${row.siteName}. ${ATTENDANCE_STATUS[row.status]}.` }))} />
          <WorkList title="Supply requests" empty="No supply requests." lines={work.supplyRequests.map((row) => ({ id: row.id, text: `${row.siteName}. ${SUPPLY_STATUS[row.status]}.` }))} />
          <WorkList title="Inspection responses" empty="No inspection responses." lines={work.inspectionResponses.map((row) => ({ id: row.id, text: `${row.siteName}. ${row.itemLabel}.` }))} />
          <WorkList title="Cleaning reports" empty="No cleaning reports." lines={work.publicReports.map((row) => ({ id: row.id, text: `${row.siteName}. ${REPORT_STATUS[row.status]}.` }))} />
        </>
      ) : null}
    </section>
  );
}

function WorkList({ title, empty, lines }: { title: string; empty: string; lines: Array<{ id: string; text: string }> }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {lines.length === 0 ? <p role="status" className="text-sm text-muted-foreground">{empty}</p> : null}
      {lines.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {lines.map((line) => (
            <li key={line.id} role="status" className="text-sm text-muted-foreground">{line.text}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

async function requestWork(sessionId: string, membershipId: string): Promise<{ work: Work } | { error: WorkError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/dashboard/work`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; error?: unknown } & Partial<Work>;
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed") {
    const assignments = Array.isArray(payload.assignments) ? payload.assignments.filter(isAssignment) : null;
    const attendance = Array.isArray(payload.attendance) ? payload.attendance.filter(isAttendance) : null;
    const supplyRequests = Array.isArray(payload.supplyRequests) ? payload.supplyRequests.filter(isSupply) : null;
    const inspectionResponses = Array.isArray(payload.inspectionResponses) ? payload.inspectionResponses.filter(isInspection) : null;
    const publicReports = Array.isArray(payload.publicReports) ? payload.publicReports.filter(isReport) : null;
    if (
      assignments !== null &&
      attendance !== null &&
      supplyRequests !== null &&
      inspectionResponses !== null &&
      publicReports !== null &&
      assignments.length === payload.assignments?.length &&
      attendance.length === payload.attendance?.length &&
      supplyRequests.length === payload.supplyRequests?.length &&
      inspectionResponses.length === payload.inspectionResponses?.length &&
      publicReports.length === payload.publicReports?.length
    ) {
      return { work: { assignments, attendance, supplyRequests, inspectionResponses, publicReports } };
    }
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") return { error: "closed" };
  return { error: "unavailable" };
}

function isAssignment(value: unknown): value is Assignment {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.siteName === "string" && typeof value.shiftName === "string" && typeof value.startDate === "string" && (value.status === "ACTIVE" || value.status === "PAUSED" || value.status === "ENDED");
}
function isAttendance(value: unknown): value is Attendance {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.siteName === "string" && (value.status === "CHECKED_IN" || value.status === "CHECKED_OUT");
}
function isSupply(value: unknown): value is Supply {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.siteName === "string" && (value.status === "SUBMITTED" || value.status === "UNDER_REVIEW" || value.status === "CHANGES_REQUESTED" || value.status === "APPROVED" || value.status === "DECLINED");
}
function isInspection(value: unknown): value is Inspection {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.siteName === "string" && typeof value.itemLabel === "string";
}
function isReport(value: unknown): value is Report {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.siteName === "string" && (value.status === "RECEIVED" || value.status === "IN_PROGRESS" || value.status === "RESOLVED" || value.status === "DISMISSED_INVALID");
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
