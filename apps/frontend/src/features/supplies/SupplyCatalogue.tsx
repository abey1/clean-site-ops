import { useEffect, useState } from "react";

import { shell } from "../../shell";

type CatalogueItem = {
  id: string;
  itemName: string;
  itemCode: string | null;
  category: string | null;
  unitOfMeasure: string;
  description: string | null;
};

export function SupplyCatalogue({
  sessionId,
  membershipId,
  revision = 0,
}: {
  sessionId: string;
  membershipId: string;
  revision?: number;
}) {
  const [items, setItems] = useState<CatalogueItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadCatalogue(sessionId, membershipId).then((rows) => {
      if (!cancelled) setItems(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, revision]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Supply catalogue</h2>
      {items === null ? <p>Loading the catalogue…</p> : null}
      {items !== null && items.length === 0 ? <p role="status">No active catalogue items.</p> : null}
      {items !== null && items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="rounded-md border border-border px-3 py-2">
              <p className="font-medium">{item.itemName}</p>
              <p>{item.unitOfMeasure}{item.itemCode ? ` · ${item.itemCode}` : ""}{item.category ? ` · ${item.category}` : ""}</p>
              {item.description ? <p>{item.description}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

async function loadCatalogue(sessionId: string, membershipId: string): Promise<CatalogueItem[]> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { items?: CatalogueItem[] };
  return Array.isArray(payload.items) ? payload.items : [];
}
