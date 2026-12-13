import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type CatalogueItem = {
  id: string;
  itemName: string;
  itemCode: string | null;
  category: string | null;
  unitOfMeasure: string;
  description: string | null;
  isActive: boolean;
};

export function SupplyCatalogue({
  sessionId,
  membershipId,
  canEdit = false,
  revision = 0,
}: {
  sessionId: string;
  membershipId: string;
  canEdit?: boolean;
  revision?: number;
}) {
  const [items, setItems] = useState<CatalogueItem[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadCatalogue(sessionId, membershipId, canEdit).then((rows) => {
      if (!cancelled) setItems(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, canEdit, revision, notice]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Supply catalogue</h2>
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {problem !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {items === null ? <p>Loading the catalogue…</p> : null}
      {items !== null && items.length === 0 ? <p role="status">No active catalogue items.</p> : null}
      {items !== null && items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="rounded-md border border-border px-3 py-2">
              <p className="font-medium">{item.itemName}</p>
              <p>{item.unitOfMeasure}{item.itemCode ? ` · ${item.itemCode}` : ""}{item.category ? ` · ${item.category}` : ""}{item.isActive ? "" : " · Inactive"}</p>
              {item.description ? <p>{item.description}</p> : null}
              {canEdit && editingId === item.id ? (
                <EditSupplyItem
                  sessionId={sessionId}
                  membershipId={membershipId}
                  item={item}
                  onCancel={() => setEditingId(null)}
                  onSaved={() => {
                    setEditingId(null);
                    setProblem(null);
                    setNotice("The catalogue item is updated.");
                  }}
                  onFailed={(message) => setProblem(message)}
                />
              ) : null}
              {canEdit && editingId !== item.id ? (
                <Button type="button" variant="outline" className="mt-2" onClick={() => { setNotice(null); setProblem(null); setEditingId(item.id); }}>
                  Edit {item.itemName}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function EditSupplyItem({
  sessionId,
  membershipId,
  item,
  onCancel,
  onSaved,
  onFailed,
}: {
  sessionId: string;
  membershipId: string;
  item: CatalogueItem;
  onCancel: () => void;
  onSaved: () => void;
  onFailed: (message: string) => void;
}) {
  const [itemName, setItemName] = useState(item.itemName);
  const [itemCode, setItemCode] = useState(item.itemCode ?? "");
  const [category, setCategory] = useState(item.category ?? "");
  const [unitOfMeasure, setUnitOfMeasure] = useState(item.unitOfMeasure);
  const [description, setDescription] = useState(item.description ?? "");
  const [isActive, setIsActive] = useState(item.isActive);
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || itemName.trim() === "" || unitOfMeasure.trim() === "") return;
        setSaving(true);
        void saveItem({ sessionId, membershipId, itemId: item.id, itemName, itemCode, category, unitOfMeasure, description, isActive }).then((result) => {
          setSaving(false);
          if (result === "updated") {
            onSaved();
            return;
          }
          onFailed(result === "code" ? "That item code is already used." : "The catalogue item could not be updated.");
        });
      }}
    >
      <Label htmlFor={`supply-name-${item.id}`}>Item name</Label>
      <Input id={`supply-name-${item.id}`} value={itemName} disabled={saving} onChange={(event) => setItemName(event.target.value)} />
      <Label htmlFor={`supply-code-${item.id}`}>Item code</Label>
      <Input id={`supply-code-${item.id}`} value={itemCode} disabled={saving} onChange={(event) => setItemCode(event.target.value)} />
      <Label htmlFor={`supply-category-${item.id}`}>Category</Label>
      <Input id={`supply-category-${item.id}`} value={category} disabled={saving} onChange={(event) => setCategory(event.target.value)} />
      <Label htmlFor={`supply-unit-${item.id}`}>Unit</Label>
      <Input id={`supply-unit-${item.id}`} value={unitOfMeasure} disabled={saving} onChange={(event) => setUnitOfMeasure(event.target.value)} />
      <Label htmlFor={`supply-description-${item.id}`}>Description</Label>
      <Input id={`supply-description-${item.id}`} value={description} disabled={saving} onChange={(event) => setDescription(event.target.value)} />
      <Label htmlFor={`supply-active-${item.id}`} className="flex items-center gap-2">
        <input id={`supply-active-${item.id}`} type="checkbox" checked={isActive} disabled={saving} onChange={(event) => setIsActive(event.target.checked)} />
        Active
      </Label>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || itemName.trim() === "" || unitOfMeasure.trim() === ""}>
          {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
          <span>{saving ? "Saving…" : "Save item"}</span>
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

async function saveItem(input: {
  sessionId: string;
  membershipId: string;
  itemId: string;
  itemName: string;
  itemCode: string;
  category: string;
  unitOfMeasure: string;
  description: string;
  isActive: boolean;
}): Promise<"updated" | "code" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/update`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "updated") return "updated";
  if (payload.error === "code") return "code";
  return "failed";
}

async function loadCatalogue(sessionId: string, membershipId: string, includeInactive: boolean): Promise<CatalogueItem[]> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId, includeInactive }),
  });
  const payload = (await response.json()) as { items?: CatalogueItem[] };
  return Array.isArray(payload.items) ? payload.items : [];
}
