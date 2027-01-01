import { useEffect, useState } from "react";
import { AlertCircle, Megaphone } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ContextualAlert } from "../notifications/NotificationCentre";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type ReportRow = {
  id: string;
  siteName: string;
  reportType: "CLEANING_ATTENTION" | "CLEANING_RELATED_HAZARD";
  description: string;
  locationDetail: string | null;
  reporterName: string | null;
  reporterEmail: string | null;
  reporterPhone: string | null;
  submittedAt: string;
  status: "RECEIVED" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED_INVALID";
  assignedCleanerName: string | null;
  assignedCleanerId?: string | null;
  cleaners: Array<{ id: string; name: string }>;
};

type ListError = "session" | "closed" | "unavailable";

const LIST_ERRORS: Record<ListError, string> = {
  session: "This session cannot show cleaning reports. Sign in again.",
  closed: "This business cannot show cleaning reports right now.",
  unavailable: "Cleaning reports could not be loaded. Try again.",
};

const REPORT_TYPES: Record<ReportRow["reportType"], string> = {
  CLEANING_ATTENTION: "Cleaning needs attention",
  CLEANING_RELATED_HAZARD: "Cleaning-related hazard",
};

const REPORT_STATUS: Record<ReportRow["status"], string> = {
  RECEIVED: "Received",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  DISMISSED_INVALID: "Dismissed",
};

export function PublicReportList({
  sessionId,
  membershipId,
  role,
  assignedCleanerId,
}: {
  sessionId: string;
  membershipId: string;
  role: "Owner" | "Supervisor" | "Receptionist";
  assignedCleanerId?: string;
}) {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const { notify } = usePageNotification();

  useEffect(() => {
    let cancelled = false;
    void requestReports(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setRows(null);
        return;
      }
      setError(null);
      setRows(result.reports);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey]);

  const errorMessage = error === null ? null : LIST_ERRORS[error];
  const visible = (rows ?? []).filter((row) => assignedCleanerId === undefined || row.assignedCleanerId === assignedCleanerId);

  return (
    <section className="flex flex-col gap-2" aria-busy={rows === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Megaphone aria-hidden="true" className="size-4 shrink-0" />
        <span>Cleaning reports</span>
      </p>
      <ContextualAlert sessionId={sessionId} membershipId={membershipId} code="PUBLIC_REPORT_RECEIVED" />
      {rows === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading cleaning reports…</p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {rows !== null && visible.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {assignedCleanerId === undefined ? "No cleaning reports have been received." : "No cleaning reports are assigned to this cleaner."}
        </p>
      ) : null}
      {rows !== null && visible.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {visible.map((row) => (
            <li key={row.id} className="flex flex-col gap-2">
              <p role="status" className="text-sm text-muted-foreground">{describe(row)}</p>
              {role === "Supervisor" && row.status !== "RESOLVED" && row.status !== "DISMISSED_INVALID" ? (
                <AssignCleaner
                  sessionId={sessionId}
                  membershipId={membershipId}
                  report={row}
                  onAssigned={() => {
                    notify({
                      variant: "success",
                      title: "Cleaner assigned successfully",
                      description: "The cleaner has been assigned to this report.",
                    });
                    setRefreshKey((value) => value + 1);
                  }}
                />
              ) : null}
              {row.status !== "RESOLVED" && row.status !== "DISMISSED_INVALID" ? (
                <DecideReport
                  sessionId={sessionId}
                  membershipId={membershipId}
                  reportId={row.id}
                  onDecided={() => {
                    notify({
                      variant: "success",
                      title: "Report updated successfully",
                      description: "The cleaning report has been updated.",
                    });
                    setRefreshKey((value) => value + 1);
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function AssignCleaner({
  sessionId,
  membershipId,
  report,
  onAssigned,
}: {
  sessionId: string;
  membershipId: string;
  report: ReportRow;
  onAssigned: () => void;
}) {
  const [cleanerUserId, setCleanerUserId] = useState(report.cleaners[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  if (report.cleaners.length === 0) {
    return <p className="text-sm text-muted-foreground">No cleaner is assigned to this site.</p>;
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || cleanerUserId === "") return;
        setPending(true);
        setNotice(null);
        void assignCleaner(sessionId, membershipId, report.id, cleanerUserId).then((result) => {
          setPending(false);
          if (result === "assigned") {
            onAssigned();
            return;
          }
          setNotice(result === "cleaner"
            ? "Choose a cleaner assigned to this site."
            : result === "closed"
              ? "This report is already finished."
              : "The cleaner could not be assigned. Try again.");
        });
      }}
    >
      <Label htmlFor={`assign-${report.id}`}>Assign cleaner</Label>
      <select
        id={`assign-${report.id}`}
        className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base"
        value={cleanerUserId}
        disabled={pending}
        onChange={(event) => setCleanerUserId(event.target.value)}
      >
        {report.cleaners.map((cleaner) => (
          <option key={cleaner.id} value={cleaner.id}>{cleaner.name}</option>
        ))}
      </select>
      {notice !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={pending || cleanerUserId === ""}>
        <span>{pending ? "Assigning…" : "Assign cleaner"}</span>
      </Button>
    </form>
  );
}

function DecideReport({
  sessionId,
  membershipId,
  reportId,
  onDecided,
}: {
  sessionId: string;
  membershipId: string;
  reportId: string;
  onDecided: () => void;
}) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<"resolve" | "dismiss" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function submit(decision: "resolve" | "dismiss") {
    if (pending !== null) return;
    if (decision === "dismiss" && reason.trim() === "") return;
    setPending(decision);
    setNotice(null);
    const result = await decideReport(sessionId, membershipId, reportId, decision, reason);
    setPending(null);
    if (result === "resolved" || result === "dismissed") {
      onDecided();
      return;
    }
    setNotice(result === "reason"
      ? "Dismissal needs a reason."
      : result === "closed"
        ? "This report is already finished."
        : "The report could not be updated. Try again.");
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => event.preventDefault()}>
      <Label htmlFor={`dismiss-${reportId}`}>Dismissal reason</Label>
      <textarea
        id={`dismiss-${reportId}`}
        value={reason}
        disabled={pending !== null}
        onChange={(event) => setReason(event.target.value)}
        className="min-h-20 rounded-md border border-input bg-input-background px-3.5 py-2 text-base"
      />
      {notice !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending !== null} onClick={() => void submit("resolve")}>
          <span>{pending === "resolve" ? "Resolving…" : "Resolve report"}</span>
        </Button>
        <Button type="button" disabled={pending !== null || reason.trim() === ""} onClick={() => void submit("dismiss")}>
          <span>{pending === "dismiss" ? "Dismissing…" : "Dismiss report"}</span>
        </Button>
      </div>
    </form>
  );
}

function describe(row: ReportRow): string {
  const location = row.locationDetail === null || row.locationDetail === "" ? "location not given" : row.locationDetail;
  const contact = [row.reporterName, row.reporterEmail, row.reporterPhone].filter((part) => part !== null && part !== "").join(", ");
  const assigned = row.assignedCleanerName === null ? "cleaner not assigned" : `assigned to ${row.assignedCleanerName}`;
  return `${row.siteName} · ${REPORT_TYPES[row.reportType]} · ${row.description} · ${location} · ${contact === "" ? "anonymous" : contact} · ${formatWhen(row.submittedAt)} · ${REPORT_STATUS[row.status]} · ${assigned}`;
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
}

async function requestReports(
  sessionId: string,
  membershipId: string,
): Promise<{ reports: ReportRow[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; reports?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.reports)) {
    const reports = payload.reports.filter(isReportRow);
    if (reports.length === payload.reports.length) return { reports };
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function isReportRow(value: unknown): value is ReportRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string"
    && typeof row.siteName === "string"
    && (row.reportType === "CLEANING_ATTENTION" || row.reportType === "CLEANING_RELATED_HAZARD")
    && typeof row.description === "string"
    && (row.locationDetail === null || typeof row.locationDetail === "string")
    && (row.reporterName === null || typeof row.reporterName === "string")
    && (row.reporterEmail === null || typeof row.reporterEmail === "string")
    && (row.reporterPhone === null || typeof row.reporterPhone === "string")
    && typeof row.submittedAt === "string"
    && (row.status === "RECEIVED" || row.status === "IN_PROGRESS" || row.status === "RESOLVED" || row.status === "DISMISSED_INVALID")
    && (row.assignedCleanerName === null || typeof row.assignedCleanerName === "string")
    && Array.isArray(row.cleaners)
    && row.cleaners.every((cleaner) => isCleaner(cleaner));
}

function isCleaner(value: unknown): value is { id: string; name: string } {
  if (typeof value !== "object" || value === null) return false;
  const cleaner = value as Record<string, unknown>;
  return typeof cleaner.id === "string" && typeof cleaner.name === "string";
}

async function decideReport(
  sessionId: string,
  membershipId: string,
  reportId: string,
  decision: "resolve" | "dismiss",
  dismissalReason: string,
): Promise<"resolved" | "dismissed" | "reason" | "closed" | "unavailable"> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/reports/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, reportId, decision, dismissalReason }),
    });
  } catch {
    return "unavailable";
  }
  let payload: { outcome?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return "unavailable";
  }
  if (payload.outcome === "resolved" || payload.outcome === "dismissed") return payload.outcome;
  if (payload.error === "reason") return "reason";
  if (payload.error === "closed") return "closed";
  return "unavailable";
}

async function assignCleaner(
  sessionId: string,
  membershipId: string,
  reportId: string,
  cleanerUserId: string,
): Promise<"assigned" | "cleaner" | "closed" | "unavailable"> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/reports/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, reportId, cleanerUserId }),
    });
  } catch {
    return "unavailable";
  }
  let payload: { outcome?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return "unavailable";
  }
  if (payload.outcome === "assigned") return "assigned";
  if (payload.error === "cleaner") return "cleaner";
  if (payload.error === "closed") return "closed";
  return "unavailable";
}
