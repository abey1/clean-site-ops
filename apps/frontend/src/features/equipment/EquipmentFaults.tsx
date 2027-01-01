import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type FaultRow = {
  id: string;
  equipmentName: string;
  siteName: string;
  faultTitle: string;
  description: string;
  status: string;
  severity?: string | null;
  reportedByUserId?: string;
  reportedByName?: string;
  resolutionNotes: string | null;
};

export function EquipmentFaults({
  sessionId,
  membershipId,
  reportedByUserId,
}: {
  sessionId: string;
  membershipId: string;
  reportedByUserId?: string;
}) {
  const [faults, setFaults] = useState<FaultRow[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { notify } = usePageNotification();

  useEffect(() => {
    let cancelled = false;
    void loadFaults(sessionId, membershipId).then((rows) => {
      if (!cancelled) setFaults(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, reloadKey]);

  const visible = (faults ?? []).filter((fault) => reportedByUserId === undefined || fault.reportedByUserId === reportedByUserId);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Equipment faults</h2>
      {faults === null ? <p>Loading faults…</p> : null}
      {faults !== null && visible.length === 0 ? (
        <p role="status">{reportedByUserId === undefined ? "No equipment faults have been reported." : "No equipment faults from this cleaner."}</p>
      ) : null}
      {visible.map((fault) => (
        <FaultItem
          key={fault.id}
          fault={fault}
          sessionId={sessionId}
          membershipId={membershipId}
          onDone={(result) => {
            if (result === "completed") {
              notify({
                variant: "success",
                title: "Fault status updated",
                description: "The equipment fault has been completed.",
              });
              setReloadKey((value) => value + 1);
              return;
            }
            notify({
              variant: "error",
              title: "Unable to update fault",
              description: "The fault could not be completed.",
            });
          }}
        />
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
      {fault.reportedByName ? <p>Reported by {fault.reportedByName}</p> : null}
      {fault.severity ? <p>Severity: {fault.severity.toLowerCase().replaceAll("_", " ")}</p> : null}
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
