import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type PendingResponse = {
  responseId: string;
  siteName: string;
  itemLabel: string;
  responseText: string;
  cleanerUserId?: string;
  cleanerName?: string;
};

export function ReviewInspectionResponse({
  sessionId,
  membershipId,
  cleanerUserId,
}: {
  sessionId: string;
  membershipId: string;
  cleanerUserId?: string;
}) {
  const [responses, setResponses] = useState<PendingResponse[]>([]);
  const [responseId, setResponseId] = useState("");
  const [decision, setDecision] = useState("APPROVED");
  const [reviewNotes, setReviewNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"response" | "decision" | "closed" | "failed" | null>(null);
  const visible = cleanerUserId === undefined ? responses : responses.filter((response) => response.cleanerUserId === cleanerUserId);
  const selected = visible.find((response) => response.responseId === responseId) ?? null;

  useEffect(() => {
    let cancelled = false;
    void loadPending(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      const scoped = cleanerUserId === undefined ? rows : rows.filter((response) => response.cleanerUserId === cleanerUserId);
      setResponses(rows);
      setResponseId((current) => current || scoped[0]?.responseId || "");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, cleanerUserId]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || responseId === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void review({ sessionId, membershipId, responseId, decision, reviewNotes }).then((result) => {
          setSaving(false);
          if (result !== "reviewed") {
            setError(result);
            return;
          }
          setNotice("The inspection response is reviewed.");
          setReviewNotes("");
          setResponses((current) => current.filter((response) => response.responseId !== responseId));
          setResponseId("");
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Review an inspection response</h2>
      {visible.length === 0 ? <p className="text-sm text-muted-foreground">No inspection response is waiting for review.</p> : null}
      {visible.length > 0 ? (
        <>
          <Label htmlFor="review-response">Response</Label>
          <select id="review-response" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={responseId} disabled={saving} onChange={(event) => setResponseId(event.target.value)}>
            {visible.map((response) => <option key={response.responseId} value={response.responseId}>{response.siteName} · {response.itemLabel}</option>)}
          </select>
          {selected !== null ? <p className="text-sm text-muted-foreground">{selected.responseText}</p> : null}
          <Label htmlFor="review-decision">Decision</Label>
          <select id="review-decision" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={decision} disabled={saving} onChange={(event) => setDecision(event.target.value)}>
            <option value="APPROVED">Approved</option>
            <option value="FURTHER_ATTENTION">Further attention</option>
          </select>
          <Label htmlFor="review-notes">Notes</Label>
          <Input id="review-notes" value={reviewNotes} disabled={saving} onChange={(event) => setReviewNotes(event.target.value)} />
        </>
      ) : null}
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
            {error === "closed" ? "That response has already been reviewed." : error === "response" ? "That response is not available." : error === "decision" ? "Choose approved or further attention." : "The review could not be saved."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || responseId === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save review"}</span>
      </Button>
    </form>
  );
}

async function loadPending(sessionId: string, membershipId: string): Promise<PendingResponse[]> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/responses/pending`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { responses?: PendingResponse[] };
  return Array.isArray(payload.responses) ? payload.responses : [];
}

async function review(input: {
  sessionId: string;
  membershipId: string;
  responseId: string;
  decision: string;
  reviewNotes: string;
}): Promise<"reviewed" | "response" | "decision" | "closed" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/responses/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "reviewed") return "reviewed";
  if (payload.error === "response" || payload.error === "decision" || payload.error === "closed") return payload.error;
  return "failed";
}
