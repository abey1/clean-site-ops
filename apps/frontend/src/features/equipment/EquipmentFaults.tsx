import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type FaultRow = {
  id: string;
  equipmentName: string;
  siteName: string;
  faultTitle: string;
  description: string;
  status: string;
  resolutionNotes: string | null;
};

export function EquipmentFaults({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [faults, setFaults] = useState<FaultRow[] | null>(null);
  const [notice, setNotice] = useState<"completed" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadFaults(sessionId, membershipId).then((rows) => {
      if (!cancelled) setFaults(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, notice]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Equipment faults</h2>
      {faults === null ? <p>Loading faults…</p> : null}
      {faults !== null && faults.length === 0 ? <p role="status">No equipment faults have been reported.</p> : null}
      {notice === "completed" ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>The fault is done.</AlertDescription>
        </Alert>
      ) : null}
      {notice === "failed" ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The fault could not be completed.</AlertDescription>
        </Alert>
      ) : null}
      {faults?.map((fault) => (
        <FaultItem key={fault.id} fault={fault} sessionId={sessionId} membershipId={membershipId} onDone={(result) => setNotice(result)} />
      ))}
    </section>
  );
}

function FaultItem({
  fault,
  sessionId,
  membershipId,
  onDone,
}: {
  fault: FaultRow;
  sessionId: string;
  membershipId: string;
  onDone: (result: "completed" | "failed") => void;
}) {
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const done = fault.status === "DONE";
  return (
    <form
      className="flex flex-col gap-2 rounded-md border border-border px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || done || notes.trim() === "") return;
        setSaving(true);
        void completeFault({ sessionId, membershipId, faultId: fault.id, notes }).then((result) => {
          setSaving(false);
          onDone(result);
        });
      }}
    >
      <p className="font-medium">{fault.faultTitle}</p>
      <p>{fault.equipmentName} · {fault.siteName}</p>
      <p>{fault.description}</p>
      <p>{done ? "Done" : "Pending"}</p>
      {done ? <p>{fault.resolutionNotes}</p> : (
        <>
          <Label htmlFor={`fault-notes-${fault.id}`}>Completion notes</Label>
          <textarea id={`fault-notes-${fault.id}`} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} className="min-h-20 rounded-md border border-input bg-input-background px-3.5 py-2 text-base" />
          <Button type="submit" disabled={saving || notes.trim() === ""}>
            {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
            <span>{saving ? "Saving…" : `Mark ${fault.faultTitle} done`}</span>
          </Button>
        </>
      )}
    </form>
  );
}

async function loadFaults(sessionId: string, membershipId: string): Promise<FaultRow[]> {
  const response = await fetch(`${shell.apiBaseUrl}/faults/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { faults?: FaultRow[] };
  return Array.isArray(payload.faults) ? payload.faults : [];
}

async function completeFault(input: {
  sessionId: string;
  membershipId: string;
  faultId: string;
  notes: string;
}): Promise<"completed" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/faults/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "completed" ? "completed" : "failed";
}
