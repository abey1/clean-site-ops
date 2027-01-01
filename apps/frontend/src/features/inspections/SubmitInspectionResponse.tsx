import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { browserStorageUrl, shell } from "../../shell";
import { preparePhotograph } from "../photographs/prepare-photograph";

type AssignedItem = {
  resultId: string;
  siteId?: string;
  siteName: string;
  itemLabel: string;
  issueNotes?: string | null;
  status?: string;
};

export function SubmitInspectionResponse({
  sessionId,
  membershipId,
  siteId,
}: {
  sessionId: string;
  membershipId: string;
  siteId?: string | null;
}) {
  const [items, setItems] = useState<AssignedItem[]>([]);
  const [resultId, setResultId] = useState("");
  const [responseText, setResponseText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"item" | "response" | "limit" | "photograph" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadItems(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      const visible = siteId ? rows.filter((row) => row.siteId === siteId) : rows;
      setItems(visible);
      setResultId((current) => current || visible[0]?.resultId || "");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, siteId]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || resultId === "" || responseText.trim() === "" || files.length > 3) return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void sendResponse({ sessionId, membershipId, resultId, responseText, files }).then((result) => {
          setSaving(false);
          if (result !== "submitted") {
            setError(result);
            return;
          }
          setResponseText("");
          setFiles([]);
          setItems((current) => current.filter((item) => item.resultId !== resultId));
          setResultId("");
          setNotice("The inspection response is saved.");
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Respond to an inspection</h2>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">No inspection item is waiting for your response.</p> : null}
      {items.length > 0 ? (
        <>
          <Label htmlFor="response-item">Checklist item</Label>
          <select id="response-item" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={resultId} disabled={saving} onChange={(event) => setResultId(event.target.value)}>
            {items.map((item) => <option key={item.resultId} value={item.resultId}>{item.siteName} · {item.itemLabel}</option>)}
          </select>
          <Label htmlFor="response-text">Response</Label>
          <Input id="response-text" value={responseText} disabled={saving} onChange={(event) => setResponseText(event.target.value)} />
          <Label htmlFor="response-photographs">Photographs</Label>
          <Input id="response-photographs" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={saving} onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 4))} />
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
            {files.length > 3 || error === "limit" ? "Only three photographs can be added to a response." : error === "item" ? "That checklist item is not assigned to you." : error === "response" ? "The response needs some text." : error === "photograph" ? "The response is saved. A photograph could not be uploaded." : "The response could not be saved."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || resultId === "" || responseText.trim() === "" || files.length > 3}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save response"}</span>
      </Button>
    </form>
  );
}

async function loadItems(sessionId: string, membershipId: string): Promise<AssignedItem[]> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/assigned`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { items?: AssignedItem[] };
  return Array.isArray(payload.items) ? payload.items : [];
}

async function sendResponse(input: {
  sessionId: string;
  membershipId: string;
  resultId: string;
  responseText: string;
  files: File[];
}): Promise<"submitted" | "item" | "response" | "limit" | "photograph" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/responses`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: input.sessionId,
      membershipId: input.membershipId,
      resultId: input.resultId,
      responseText: input.responseText,
    }),
  });
  const created = (await response.json()) as { outcome?: unknown; responseId?: unknown; error?: unknown };
  if (created.error === "item" || created.error === "response") return created.error;
  if (created.outcome !== "submitted" || typeof created.responseId !== "string") return "failed";
  for (const file of input.files) {
    const prepared = await preparePhotograph(file, shell.apiBaseUrl);
    if ("error" in prepared) return "photograph";
    const authorised = await fetch(`${shell.apiBaseUrl}/inspections/responses/photograph`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: input.sessionId, membershipId: input.membershipId, responseId: created.responseId }),
    });
    const upload = (await authorised.json()) as { outcome?: unknown; attachmentId?: unknown; uploadUrl?: unknown; error?: unknown };
    if (upload.error === "limit") return "limit";
    if (upload.outcome !== "authorised" || typeof upload.uploadUrl !== "string" || typeof upload.attachmentId !== "string") return "photograph";
    const stored = await fetch(browserStorageUrl(upload.uploadUrl), {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/webp" },
      body: prepared.photograph.blob,
    });
    if (!stored.ok) return "photograph";
    await fetch(`${shell.apiBaseUrl}/inspections/responses/photograph/ready`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: input.sessionId, membershipId: input.membershipId, responseId: created.responseId, attachmentId: upload.attachmentId }),
    });
  }
  return "submitted";
}
