import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type CorrectiveItem = { resultId: string; siteName: string; itemLabel: string; responsibleCleanerId: string | null };
type CleanerChoice = { userId: string; name: string };

export function AssignCorrectiveCleaner({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [items, setItems] = useState<CorrectiveItem[]>([]);
  const [cleaners, setCleaners] = useState<CleanerChoice[]>([]);
  const [resultId, setResultId] = useState("");
  const [cleanerUserId, setCleanerUserId] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"item" | "cleaner" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadWork(sessionId, membershipId).then((work) => {
      if (cancelled) return;
      setItems(work.items);
      setCleaners(work.cleaners);
      setResultId((current) => current || work.items[0]?.resultId || "");
      setCleanerUserId((current) => current || work.cleaners[0]?.userId || "");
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
        if (saving || resultId === "" || cleanerUserId === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void assign({ sessionId, membershipId, resultId, cleanerUserId }).then((result) => {
          setSaving(false);
          if (result !== "assigned") {
            setError(result);
            return;
          }
          setNotice("The cleaner is assigned.");
          setItems((current) => current.map((item) => item.resultId === resultId ? { ...item, responsibleCleanerId: cleanerUserId } : item));
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Assign a corrective cleaner</h2>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">No checklist item needs a cleaner.</p> : null}
      {items.length > 0 ? (
        <>
          <Label htmlFor="corrective-item">Checklist item</Label>
          <select id="corrective-item" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={resultId} disabled={saving} onChange={(event) => setResultId(event.target.value)}>
            {items.map((item) => <option key={item.resultId} value={item.resultId}>{item.siteName} · {item.itemLabel}</option>)}
          </select>
          <Label htmlFor="corrective-cleaner">Cleaner</Label>
          <select id="corrective-cleaner" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={cleanerUserId} disabled={saving || cleaners.length === 0} onChange={(event) => setCleanerUserId(event.target.value)}>
            {cleaners.length === 0 ? <option value="">No active cleaner</option> : null}
            {cleaners.map((cleaner) => <option key={cleaner.userId} value={cleaner.userId}>{cleaner.name}</option>)}
          </select>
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
            {error === "cleaner" ? "That cleaner is not available." : error === "item" ? "That checklist item cannot be assigned." : "The cleaner could not be assigned."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || resultId === "" || cleanerUserId === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Assign cleaner"}</span>
      </Button>
    </form>
  );
}

async function loadWork(sessionId: string, membershipId: string): Promise<{ items: CorrectiveItem[]; cleaners: CleanerChoice[] }> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/corrective`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { items?: CorrectiveItem[]; cleaners?: CleanerChoice[] };
  return {
    items: Array.isArray(payload.items) ? payload.items : [],
    cleaners: Array.isArray(payload.cleaners) ? payload.cleaners : [],
  };
}

async function assign(input: {
  sessionId: string;
  membershipId: string;
  resultId: string;
  cleanerUserId: string;
}): Promise<"assigned" | "item" | "cleaner" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/corrective/assign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "assigned") return "assigned";
  if (payload.error === "item" || payload.error === "cleaner") return payload.error;
  return "failed";
}
