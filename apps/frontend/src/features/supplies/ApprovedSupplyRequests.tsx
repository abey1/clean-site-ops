import { useEffect, useState } from "react";

import { shell } from "../../shell";

type ApprovedLine = {
  itemName: string;
  unitOfMeasure: string;
  requestedQuantity: string;
  approvedQuantity: string | null;
};

type ApprovedRequest = {
  id: string;
  siteName: string;
  requestedByName: string;
  approvedByName: string;
  approvedAt: string;
  lines: ApprovedLine[];
};

export function ApprovedSupplyRequests({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [requests, setRequests] = useState<ApprovedRequest[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadApproved(sessionId, membershipId).then((rows) => {
      if (!cancelled) setRequests(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Approved supply requests</h2>
      {requests === null ? <p>Loading approved requests…</p> : null}
      {requests !== null && requests.length === 0 ? <p role="status">No approved supply requests.</p> : null}
      {requests !== null && requests.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {requests.map((request) => (
            <li key={request.id} className="rounded-md border border-border px-3 py-2">
              <p className="font-medium">{request.siteName}</p>
              <p>Requested by {request.requestedByName}</p>
              <p>Approved by {request.approvedByName}</p>
              <p>Approved {formatWhen(request.approvedAt)}</p>
              <ul className="mt-2 flex flex-col gap-1">
                {request.lines.map((line) => (
                  <li key={`${request.id}-${line.itemName}`}>
                    {line.itemName}: requested {line.requestedQuantity} {line.unitOfMeasure}
                    {line.approvedQuantity !== null ? `, approved ${line.approvedQuantity}` : ""}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Australia/Adelaide",
  }).format(parsed);
}

async function loadApproved(sessionId: string, membershipId: string): Promise<ApprovedRequest[]> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/approved`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { requests?: ApprovedRequest[] };
  return Array.isArray(payload.requests) ? payload.requests : [];
}
