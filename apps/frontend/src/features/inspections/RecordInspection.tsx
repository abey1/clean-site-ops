import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type OpenItem = {
  templateItemId: string;
  itemLabel: string;
  expectedStandard: string | null;
  sortOrder: number;
};

type OpenInspection = {
  inspectionId: string;
  siteName: string;
  templateName: string;
  versionNumber: number;
  items: OpenItem[];
};

const outcomeLabels = [
  { value: "PASS", label: "Pass" },
  { value: "NEEDS_ATTENTION", label: "Needs attention" },
  { value: "NOT_APPLICABLE", label: "Not applicable" },
] as const;

export function RecordInspection({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [inspections, setInspections] = useState<OpenInspection[]>([]);
  const [inspectionId, setInspectionId] = useState("");
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"result" | "closed" | "missing" | "failed" | null>(null);
  const selected = inspections.find((inspection) => inspection.inspectionId === inspectionId) ?? null;
  const ready = selected !== null && selected.items.every((item) => outcomes[item.templateItemId] !== undefined && outcomes[item.templateItemId] !== "");

  useEffect(() => {
    let cancelled = false;
    void loadOpen(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      setInspections(rows);
      setInspectionId((current) => current || rows[0]?.inspectionId || "");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || !ready || selected === null) return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void saveResults({
          sessionId,
          membershipId,
          inspectionId: selected.inspectionId,
          results: selected.items.map((item) => ({
            templateItemId: item.templateItemId,
            outcome: outcomes[item.templateItemId] ?? "",
            issueNotes: notes[item.templateItemId] ?? "",
          })),
        }).then((result) => {
          setSaving(false);
          if (result !== "recorded") {
            setError(result);
            return;
          }
          setNotice("The inspection result is saved.");
          setInspections((current) => current.filter((inspection) => inspection.inspectionId !== selected.inspectionId));
          setInspectionId("");
          setOutcomes({});
          setNotes({});
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Record an inspection</h2>
      {inspections.length === 0 ? <p className="text-sm text-muted-foreground">No inspection is waiting for a result.</p> : null}
      {inspections.length > 0 ? (
        <>
          <Label htmlFor="record-inspection">Inspection</Label>
          <select id="record-inspection" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={inspectionId} disabled={saving} onChange={(event) => setInspectionId(event.target.value)}>
            {inspections.map((inspection) => (
              <option key={inspection.inspectionId} value={inspection.inspectionId}>
                {inspection.siteName} · {inspection.templateName} · version {inspection.versionNumber}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {selected?.items.map((item) => (
        <div key={item.templateItemId} className="flex flex-col gap-2">
          <Label htmlFor={`outcome-${item.templateItemId}`}>{item.itemLabel}</Label>
          {item.expectedStandard !== null ? <p className="text-sm text-muted-foreground">{item.expectedStandard}</p> : null}
          <select
            id={`outcome-${item.templateItemId}`}
            className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base"
            value={outcomes[item.templateItemId] ?? ""}
            disabled={saving}
            onChange={(event) => setOutcomes((current) => ({ ...current, [item.templateItemId]: event.target.value }))}
          >
            <option value="">Choose an outcome</option>
            {outcomeLabels.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
          <Label htmlFor={`notes-${item.templateItemId}`}>Notes</Label>
          <Input id={`notes-${item.templateItemId}`} value={notes[item.templateItemId] ?? ""} disabled={saving} onChange={(event) => setNotes((current) => ({ ...current, [item.templateItemId]: event.target.value }))} />
        </div>
      ))}
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {error === "closed" ? "That inspection result is already saved." : error === "result" ? "Choose an outcome for every checklist item." : error === "missing" ? "That inspection is not available." : "The inspection result could not be saved."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || !ready}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save inspection"}</span>
      </Button>
    </form>
  );
}

async function loadOpen(sessionId: string, membershipId: string): Promise<OpenInspection[]> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/open`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { inspections?: OpenInspection[] };
  return Array.isArray(payload.inspections) ? payload.inspections : [];
}

async function saveResults(input: {
  sessionId: string;
  membershipId: string;
  inspectionId: string;
  results: Array<{ templateItemId: string; outcome: string; issueNotes: string }>;
}): Promise<"recorded" | "result" | "closed" | "missing" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/results`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "recorded") return "recorded";
  if (payload.error === "result" || payload.error === "closed" || payload.error === "missing") return payload.error;
  return "failed";
}
