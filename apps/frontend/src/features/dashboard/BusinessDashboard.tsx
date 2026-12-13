import { useEffect, useState } from "react";
import { AlertCircle, LayoutDashboard } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";

type DashboardSite = {
  siteId: string;
  siteName: string;
  checkedIn: number;
  attendanceRecorded: boolean;
  supplyOpen: number;
  supplyRecorded: boolean;
  faultsOpen: number;
  faultsRecorded: boolean;
  inspectionIssues: number;
  inspectionsRecorded: boolean;
  publicReportsOpen: number;
  publicReportsRecorded: boolean;
  qrLabel: "ACTIVE" | "DAMAGED" | "PENDING" | "RETIRED" | "none";
  qrReplacementPending: boolean;
  qrReplacementRecorded: boolean;
};

type DashboardError = "session" | "closed" | "unavailable";

const DASHBOARD_ERRORS: Record<DashboardError, string> = {
  session: "This session cannot show the dashboard. Sign in again.",
  closed: "This business cannot show the dashboard right now.",
  unavailable: "The dashboard could not be loaded. Try again.",
};

const QR_LABELS: Record<Exclude<DashboardSite["qrLabel"], "none">, string> = {
  ACTIVE: "QR label active",
  DAMAGED: "QR label damaged",
  PENDING: "QR label pending",
  RETIRED: "QR label retired",
};

export function BusinessDashboard({
  sessionId,
  membershipId,
  audience = "owner",
}: {
  sessionId: string;
  membershipId: string;
  audience?: "owner" | "supervisor";
}) {
  const [sites, setSites] = useState<DashboardSite[] | null>(null);
  const [error, setError] = useState<DashboardError | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestDashboard(sessionId, membershipId, audience).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setSites(null);
        return;
      }
      setError(null);
      setSites(result.sites);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, audience]);

  const errorMessage = error === null ? null : DASHBOARD_ERRORS[error];

  return (
    <section className="flex flex-col gap-2" aria-busy={sites === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <LayoutDashboard aria-hidden="true" className="size-4 shrink-0" />
        <span>{audience === "supervisor" ? "Assigned sites" : "Business dashboard"}</span>
      </p>
      {sites === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading the dashboard…</p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {sites !== null && sites.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {audience === "supervisor" ? "No operational records are on your sites." : "No operational records are on the dashboard."}
        </p>
      ) : null}
      {sites !== null && sites.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {sites.map((site) => (
            <li key={site.siteId} className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">{site.siteName}</p>
              {panels(site).map((line) => (
                <p key={line} role="status" className="text-sm text-muted-foreground">{line}</p>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function panels(site: DashboardSite): string[] {
  const lines: string[] = [];
  if (site.checkedIn > 0) lines.push(`${site.checkedIn} checked in`);
  else if (site.attendanceRecorded) lines.push("Attendance is checked out");
  if (site.supplyOpen > 0) lines.push(`${site.supplyOpen} supply ${site.supplyOpen === 1 ? "request" : "requests"} open`);
  else if (site.supplyRecorded) lines.push("Supply requests are settled");
  if (site.faultsOpen > 0) lines.push(`${site.faultsOpen} equipment ${site.faultsOpen === 1 ? "fault" : "faults"} open`);
  else if (site.faultsRecorded) lines.push("Equipment faults are completed");
  if (site.inspectionIssues > 0) lines.push(`${site.inspectionIssues} inspection ${site.inspectionIssues === 1 ? "issue" : "issues"}`);
  else if (site.inspectionsRecorded) lines.push("Inspections are completed");
  if (site.publicReportsOpen > 0) lines.push(`${site.publicReportsOpen} public ${site.publicReportsOpen === 1 ? "report" : "reports"} open`);
  else if (site.publicReportsRecorded) lines.push("Public reports are closed");
  const qr = qrLine(site);
  if (qr !== null) lines.push(qr);
  return lines;
}

function qrLine(site: DashboardSite): string | null {
  const label = site.qrLabel === "none" ? null : QR_LABELS[site.qrLabel];
  const replacement = site.qrReplacementPending
    ? "Replacement pending"
    : site.qrReplacementRecorded
      ? "Replacement is settled"
      : null;
  if (label === null && replacement === null) return null;
  if (label === null) return replacement;
  if (replacement === null) return `${label}.`;
  return `${label}. ${replacement}.`;
}

async function requestDashboard(
  sessionId: string,
  membershipId: string,
  audience: "owner" | "supervisor",
): Promise<{ sites: DashboardSite[] } | { error: DashboardError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}${audience === "supervisor" ? "/dashboard/sites" : "/dashboard"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; sites?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.sites)) {
    const sites = payload.sites.filter(isDashboardSite);
    if (sites.length === payload.sites.length) return { sites };
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function isDashboardSite(value: unknown): value is DashboardSite {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.siteId === "string" &&
    typeof row.siteName === "string" &&
    typeof row.checkedIn === "number" &&
    typeof row.attendanceRecorded === "boolean" &&
    typeof row.supplyOpen === "number" &&
    typeof row.supplyRecorded === "boolean" &&
    typeof row.faultsOpen === "number" &&
    typeof row.faultsRecorded === "boolean" &&
    typeof row.inspectionIssues === "number" &&
    typeof row.inspectionsRecorded === "boolean" &&
    typeof row.publicReportsOpen === "number" &&
    typeof row.publicReportsRecorded === "boolean" &&
    (row.qrLabel === "ACTIVE" || row.qrLabel === "DAMAGED" || row.qrLabel === "PENDING" || row.qrLabel === "RETIRED" || row.qrLabel === "none") &&
    typeof row.qrReplacementPending === "boolean" &&
    typeof row.qrReplacementRecorded === "boolean"
  );
}
