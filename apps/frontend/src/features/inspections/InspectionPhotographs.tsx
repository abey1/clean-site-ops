import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { browserStorageUrl, shell } from "../../shell";
import { preparePhotograph } from "../photographs/prepare-photograph";

type SavedInspection = { inspectionId: string; siteName: string; templateName: string };

export function InspectionPhotographs({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [inspections, setInspections] = useState<SavedInspection[]>([]);
  const [inspectionId, setInspectionId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"limit" | "inspection" | "photograph" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadSaved(sessionId, membershipId).then((rows) => {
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
        if (saving || inspectionId === "" || files.length === 0 || files.length > 3) return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void uploadPhotographs({ sessionId, membershipId, inspectionId, files }).then((result) => {
          setSaving(false);
          if (result !== "saved") {
            setError(result);
            return;
          }
          setFiles([]);
          setNotice("The inspection photographs are saved.");
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Add inspection photographs</h2>
      {inspections.length === 0 ? <p className="text-sm text-muted-foreground">No saved inspection is waiting for photographs.</p> : null}
      {inspections.length > 0 ? (
        <>
          <Label htmlFor="photo-inspection">Inspection</Label>
          <select id="photo-inspection" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={inspectionId} disabled={saving} onChange={(event) => setInspectionId(event.target.value)}>
            {inspections.map((inspection) => (
              <option key={inspection.inspectionId} value={inspection.inspectionId}>{inspection.siteName} · {inspection.templateName}</option>
            ))}
          </select>
          <Label htmlFor="inspection-photographs">Photographs</Label>
          <Input id="inspection-photographs" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={saving} onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 4))} />
        </>
      ) : null}
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null || files.length > 3 ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {files.length > 3 || error === "limit" ? "Only three photographs can be added to an inspection." : error === "inspection" ? "That inspection is not available." : error === "photograph" ? "A photograph could not be uploaded." : "The photographs could not be saved."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || inspectionId === "" || files.length === 0 || files.length > 3}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save photographs"}</span>
      </Button>
    </form>
  );
}

async function loadSaved(sessionId: string, membershipId: string): Promise<SavedInspection[]> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/saved`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { inspections?: SavedInspection[] };
  return Array.isArray(payload.inspections) ? payload.inspections : [];
}

async function uploadPhotographs(input: {
  sessionId: string;
  membershipId: string;
  inspectionId: string;
  files: File[];
}): Promise<"saved" | "limit" | "inspection" | "photograph" | "failed"> {
  for (const file of input.files) {
    const prepared = await preparePhotograph(file, shell.apiBaseUrl);
    if ("error" in prepared) return "photograph";
    const authorised = await fetch(`${shell.apiBaseUrl}/inspections/photograph`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: input.sessionId, membershipId: input.membershipId, inspectionId: input.inspectionId }),
    });
    const upload = (await authorised.json()) as { outcome?: unknown; attachmentId?: unknown; uploadUrl?: unknown; error?: unknown };
    if (upload.error === "limit") return "limit";
    if (upload.error === "inspection") return "inspection";
    if (upload.outcome !== "authorised" || typeof upload.uploadUrl !== "string" || typeof upload.attachmentId !== "string") return "failed";
    const stored = await fetch(browserStorageUrl(upload.uploadUrl), {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/webp" },
      body: prepared.photograph.blob,
    });
    if (!stored.ok) return "photograph";
    const ready = await fetch(`${shell.apiBaseUrl}/inspections/photograph/ready`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: input.sessionId,
        membershipId: input.membershipId,
        inspectionId: input.inspectionId,
        attachmentId: upload.attachmentId,
      }),
    });
    const queued = (await ready.json()) as { outcome?: unknown };
    if (queued.outcome !== "queued") return "failed";
  }
  return "saved";
}
