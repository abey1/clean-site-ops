import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type RequestLine = {
  id: string;
  itemName: string;
  unitOfMeasure: string;
  requestedQuantity: string;
  approvedQuantity: string | null;
};

type SupplyRequestRow = {
  id: string;
  status: string;
  siteName: string;
  requestedByUserId?: string;
  requestedByName: string;
  lines: RequestLine[];
};

const statusLabels: Record<string, string> = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved",
  DECLINED: "Declined",
};

const openStatuses = new Set(["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED"]);

export function SupplyRequests({
  sessionId,
  membershipId,
  requestedByUserId,
}: {
  sessionId: string;
  membershipId: string;
  requestedByUserId?: string;
}) {
  const [requests, setRequests] = useState<SupplyRequestRow[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const { notify } = usePageNotification();

  useEffect(() => {
    let cancelled = false;
    void loadRequests(sessionId, membershipId).then((rows) => {
      if (!cancelled) setRequests(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, reloadKey]);

  const visible = (requests ?? []).filter((request) => requestedByUserId === undefined || request.requestedByUserId === requestedByUserId);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Supply requests</h2>
      {problem !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {requests === null ? <p>Loading supply requests…</p> : null}
      {requests !== null && visible.length === 0 ? (
        <p role="status">{requestedByUserId === undefined ? "No supply requests." : "No supply requests from this cleaner."}</p>
      ) : null}
      {requests !== null && visible.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {visible.map((request) => (
            <li key={request.id} className="rounded-md border border-border px-3 py-2">
              <p className="font-medium">{request.siteName}</p>
              <p>{request.requestedByName} · {statusLabels[request.status] ?? request.status}</p>
              <ul className="mt-2 flex flex-col gap-1">
                {request.lines.map((line) => (
                  <li key={line.id}>
                    {line.itemName}: requested {line.requestedQuantity} {line.unitOfMeasure}
                    {line.approvedQuantity !== null ? `, approved ${line.approvedQuantity}` : ""}
                  </li>
                ))}
              </ul>
              {openStatuses.has(request.status) ? (
                <DecideRequest
                  sessionId={sessionId}
                  membershipId={membershipId}
                  request={request}
                  onDecided={(message) => {
                    setProblem(null);
                    notify({
                      variant: "success",
                      title: "Supply request processed",
                      description: message,
                    });
                    setReloadKey((value) => value + 1);
                  }}
                  onFailed={(message) => setProblem(message)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function DecideRequest({
  sessionId,
  membershipId,
  request,
  onDecided,
  onFailed,
}: {
  sessionId: string;
  membershipId: string;
  request: SupplyRequestRow;
  onDecided: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>(() => Object.fromEntries(request.lines.map((line) => [line.id, line.approvedQuantity ?? line.requestedQuantity])));
  const [saving, setSaving] = useState(false);

  function decide(action: "amend" | "changes" | "approve" | "decline") {
    if (saving) return;
    if ((action === "changes" || action === "decline") && notes.trim() === "") {
      onFailed("A note is required for that decision.");
      return;
    }
    setSaving(true);
    void saveDecision({
      sessionId,
      membershipId,
      requestId: request.id,
      action,
      notes,
      lines: request.lines.map((line) => ({ lineId: line.id, approvedQuantity: quantities[line.id] ?? line.requestedQuantity })),
    }).then((result) => {
      setSaving(false);
      if (result !== "decided") {
        onFailed(result === "notes" ? "A note is required for that decision." : result === "closed" ? "That request is already finished." : "The request could not be updated.");
        return;
      }
      const message = action === "approve"
        ? "The supply request is approved."
        : action === "decline"
          ? "The supply request is declined."
          : action === "changes"
            ? "Changes have been requested."
            : "The quantities were amended.";
      onDecided(message);
    });
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      {request.lines.map((line) => (
        <div key={line.id} className="flex flex-col gap-2">
          <Label htmlFor={`approved-${line.id}`}>Approved {line.itemName}</Label>
          <Input id={`approved-${line.id}`} inputMode="decimal" value={quantities[line.id] ?? ""} disabled={saving} onChange={(event) => setQuantities((current) => ({ ...current, [line.id]: event.target.value }))} />
        </div>
      ))}
      <Label htmlFor={`notes-${request.id}`}>Decision notes</Label>
      <Input id={`notes-${request.id}`} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={() => decide("amend")}>
          {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
          <span>Amend quantities</span>
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => decide("changes")}>Request changes</Button>
        <Button type="button" disabled={saving} onClick={() => decide("approve")}>Approve</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => decide("decline")}>Decline</Button>
      </div>
    </div>
  );
}

async function loadRequests(sessionId: string, membershipId: string): Promise<SupplyRequestRow[]> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { requests?: SupplyRequestRow[] };
  return Array.isArray(payload.requests) ? payload.requests : [];
}

async function saveDecision(input: {
  sessionId: string;
  membershipId: string;
  requestId: string;
  action: "amend" | "changes" | "approve" | "decline";
  notes: string;
  lines: Array<{ lineId: string; approvedQuantity: string }>;
}): Promise<"decided" | "notes" | "closed" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/requests/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "decided") return "decided";
  if (payload.error === "notes" || payload.error === "closed") return payload.error;
  return "failed";
}
