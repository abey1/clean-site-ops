import { useEffect, useState } from "react";

import { shell } from "../../shell";

type HistoryResponse = { responseText: string; decision: string | null };
type HistoryItem = {
  itemLabel: string;
  outcome: string;
  status: string;
  issueNotes?: string | null;
  responsibleCleanerId?: string | null;
  responses: HistoryResponse[];
};
type HistoryRecord = { inspectionId: string; siteName: string; status: string; submittedAt?: string | null; items: HistoryItem[] };

export function InspectionHistory({
  sessionId,
  membershipId,
  cleanerUserId,
}: {
  sessionId: string;
  membershipId: string;
  cleanerUserId?: string;
}) {
  const [inspections, setInspections] = useState<HistoryRecord[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadHistory(sessionId, membershipId).then((rows) => {
      if (!cancelled) setInspections(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  const visible = (inspections ?? [])
    .map((inspection) => ({
      ...inspection,
      items: cleanerUserId === undefined
        ? inspection.items
        : inspection.items.filter((item) => item.responsibleCleanerId === cleanerUserId),
    }))
    .filter((inspection) => cleanerUserId === undefined || inspection.items.length > 0);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Inspection history</h2>
      {inspections === null ? <p className="text-sm text-muted-foreground">Loading inspection history…</p> : null}
      {inspections !== null && visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {cleanerUserId === undefined ? "No completed inspection is on record." : "No inspection issues are recorded for this cleaner."}
        </p>
      ) : null}
      {visible.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {visible.map((inspection) => (
            <li key={inspection.inspectionId} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium text-foreground">{inspection.siteName} · {label(inspection.status)}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {inspection.items.map((item) => (
                  <li key={`${inspection.inspectionId}-${item.itemLabel}`}>
                    <p className="text-sm text-foreground">{item.itemLabel} · {label(item.outcome)} · {label(item.status)}</p>
                    {item.issueNotes ? <p className="text-sm text-muted-foreground">{item.issueNotes}</p> : null}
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
  try {
    const response = await fetch(`${shell.apiBaseUrl}/inspections/history`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const payload = (await response.json()) as { inspections?: HistoryRecord[] };
    return Array.isArray(payload.inspections) ? payload.inspections : [];
  } catch {
    return [];
  }
}
