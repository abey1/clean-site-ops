import { useEffect, useState } from "react";

import { shell } from "../../shell";

type HistoryResponse = { responseText: string; decision: string | null };
type HistoryItem = { itemLabel: string; outcome: string; status: string; responses: HistoryResponse[] };
type HistoryRecord = { inspectionId: string; siteName: string; status: string; items: HistoryItem[] };

export function InspectionHistory({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [inspections, setInspections] = useState<HistoryRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    void loadHistory(sessionId, membershipId).then((rows) => {
      if (!cancelled) setInspections(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Inspection history</h2>
      {inspections.length === 0 ? <p className="text-sm text-muted-foreground">No completed inspection is on record.</p> : null}
      {inspections.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {inspections.map((inspection) => (
            <li key={inspection.inspectionId} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium text-foreground">{inspection.siteName} · {label(inspection.status)}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {inspection.items.map((item) => (
                  <li key={`${inspection.inspectionId}-${item.itemLabel}`}>
                    <p className="text-sm text-foreground">{item.itemLabel} · {label(item.outcome)}</p>
                    {item.responses.map((response) => (
                      <p key={response.responseText} className="text-sm text-muted-foreground">{response.responseText}{response.decision === null ? "" : ` · ${label(response.decision)}`}</p>
                    ))}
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

function label(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}

async function loadHistory(sessionId: string, membershipId: string): Promise<HistoryRecord[]> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/history`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { inspections?: HistoryRecord[] };
  return Array.isArray(payload.inspections) ? payload.inspections : [];
}
