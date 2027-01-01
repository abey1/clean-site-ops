import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { preparePhotograph } from "../photographs/prepare-photograph";
import { browserStorageUrl, shell } from "../../shell";

type AssignedReport = {
  reportId: string;
  siteId?: string;
  siteName: string;
  description: string;
  status: string;
  notes: string | null;
  submittedAt?: string;
};

export function CleanerReports({
  sessionId,
  membershipId,
  siteId,
}: {
  sessionId: string;
  membershipId: string;
  siteId?: string | null;
}) {
  const [reports, setReports] = useState<AssignedReport[]>([]);
  const [notice, setNotice] = useState<"started" | "failed" | "photograph" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadReports(sessionId, membershipId).then((rows) => {
      if (!cancelled) setReports(siteId ? rows.filter((row) => row.siteId === siteId) : rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, notice, siteId]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Assigned reports</h2>
      {reports.length === 0 ? <p className="text-sm text-muted-foreground">No report is assigned to you.</p> : null}
      {notice === "started" ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>The report is in progress.</AlertDescription>
        </Alert>
      ) : null}
      {notice === "failed" || notice === "photograph" ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {notice === "photograph"
              ? "The report is in progress. A photograph could not be uploaded."
              : "The report could not be updated."}
          </AlertDescription>
        </Alert>
      ) : null}
      {reports.map((report) => (
        <CleanerReport
          key={report.reportId}
          report={report}
          sessionId={sessionId}
          membershipId={membershipId}
          onDone={(result) => setNotice(result)}
        />
      ))}
    </section>
  );
}

function CleanerReport({
  report,
  sessionId,
  membershipId,
  onDone,
}: {
  report: AssignedReport;
  sessionId: string;
  membershipId: string;
  onDone: (result: "started" | "failed" | "photograph") => void;
}) {
  const [notes, setNotes] = useState(report.notes ?? "");
  const [photographs, setPhotographs] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const finished = report.status === "RESOLVED" || report.status === "DISMISSED_INVALID";
  return (
    <form
      className="flex flex-col gap-2 rounded-md border border-border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || finished) return;
        setSaving(true);
        void saveReport({ sessionId, membershipId, reportId: report.reportId, notes, photographs }).then((result) => {
          setSaving(false);
          onDone(result);
        });
      }}
    >
      <p className="text-sm text-foreground">{report.siteName} · {report.description} · {labelStatus(report.status)}{report.submittedAt ? ` · ${new Date(report.submittedAt).toLocaleDateString("en-AU")}` : ""}</p>
      {finished ? null : (
        <>
          <Label htmlFor={`notes-${report.reportId}`}>Completion notes</Label>
          <textarea id={`notes-${report.reportId}`} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} className="min-h-20 rounded-md border border-input bg-input-background px-3.5 py-2 text-base" />
          <Label htmlFor={`photos-${report.reportId}`}>Photographs</Label>
          <input id={`photos-${report.reportId}`} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={saving} onChange={(event) => setPhotographs([...(event.target.files ?? [])].slice(0, 3))} />
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
            <span>{saving ? "Saving…" : "Start work"}</span>
          </Button>
        </>
      )}
    </form>
  );
}

function labelStatus(status: string): string {
  if (status === "IN_PROGRESS") return "In progress";
  if (status === "RESOLVED") return "Resolved";
  if (status === "DISMISSED_INVALID") return "Dismissed";
  return "Received";
}

async function loadReports(sessionId: string, membershipId: string): Promise<AssignedReport[]> {
  const response = await fetch(`${shell.apiBaseUrl}/reports/assigned`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { outcome?: unknown; reports?: AssignedReport[] };
  return payload.outcome === "listed" && Array.isArray(payload.reports) ? payload.reports : [];
}

async function saveReport(input: {
  sessionId: string;
  membershipId: string;
  reportId: string;
  notes: string;
  photographs: File[];
}): Promise<"started" | "failed" | "photograph"> {
  const started = await fetch(`${shell.apiBaseUrl}/reports/progress`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: input.sessionId,
      membershipId: input.membershipId,
      reportId: input.reportId,
      notes: input.notes,
    }),
  });
  const progress = (await started.json()) as { outcome?: unknown };
  if (progress.outcome !== "started") return "failed";
  for (const file of input.photographs) {
    const prepared = await preparePhotograph(file, shell.apiBaseUrl);
    if ("error" in prepared) return "photograph";
    const authorised = await fetch(`${shell.apiBaseUrl}/attachments/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: input.sessionId, membershipId: input.membershipId, reportId: input.reportId }),
    });
    const upload = (await authorised.json()) as { outcome?: unknown; uploadUrl?: unknown };
    if (upload.outcome !== "authorised" || typeof upload.uploadUrl !== "string") return "photograph";
    const stored = await fetch(browserStorageUrl(upload.uploadUrl), {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/webp" },
      body: prepared.photograph.blob,
    });
    if (!stored.ok) return "photograph";
  }
  return "started";
}
