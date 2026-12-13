import { useEffect, useState } from "react";

import { shell } from "../../shell";

type EquipmentRow = {
  id: string;
  siteName: string;
  equipmentName: string;
  assetTag: string | null;
  conditionStatus: string;
  labelId: string;
};

const conditionLabels: Record<string, string> = {
  GOOD: "Good",
  NEEDS_ATTENTION: "Needs attention",
  OUT_OF_SERVICE: "Out of service",
  RETIRED: "Retired",
};

export function EquipmentList({
  sessionId,
  membershipId,
  revision,
}: {
  sessionId: string;
  membershipId: string;
  revision: number;
}) {
  const [rows, setRows] = useState<EquipmentRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadEquipment(sessionId, membershipId).then((equipment) => {
      if (!cancelled) setRows(equipment);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, revision]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Equipment</h2>
      {rows === null ? <p>Loading equipment…</p> : null}
      {rows !== null && rows.length === 0 ? <p role="status">No equipment is registered for your sites.</p> : null}
      {rows !== null && rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-md border border-border px-3 py-2">
              <p className="font-medium">{row.equipmentName}</p>
              <p>{row.siteName}{row.assetTag ? ` · ${row.assetTag}` : ""}</p>
              <p>{conditionLabels[row.conditionStatus] ?? row.conditionStatus}</p>
              <p>Permanent code {row.labelId}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

async function loadEquipment(sessionId: string, membershipId: string): Promise<EquipmentRow[]> {
  const response = await fetch(`${shell.apiBaseUrl}/equipment/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { equipment?: EquipmentRow[] };
  return Array.isArray(payload.equipment) ? payload.equipment : [];
}
