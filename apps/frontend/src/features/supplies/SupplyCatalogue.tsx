import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronRight, Loader2, Package, Search } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePageNotification } from "../shell/page-notification";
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
  layout = "list",
}: {
  sessionId: string;
  membershipId: string;
  canEdit?: boolean;
  revision?: number;
  layout?: "list" | "board";
}) {
  const [items, setItems] = useState<CatalogueItem[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { notify } = usePageNotification();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("item"));
  const [sort, setSort] = useState<"name" | "nameDesc">("name");
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [localRevision, setLocalRevision] = useState(0);
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1280px)").matches);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const apply = () => setWide(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("item")) return;
    url.searchParams.delete("item");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    void loadCatalogue(sessionId, membershipId, canEdit).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setLoadError(true);
        setItems(null);
        return;
      }
      setItems(result.items);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, canEdit, revision, localRevision]);

  const categories = useMemo(() => [...new Set((items ?? []).map((item) => item.category).filter((value): value is string => value !== null && value !== ""))].sort(), [items]);
  const visible = (items ?? []).filter((item) => {
    if (status === "active" && !item.isActive) return false;
    if (status === "inactive" && item.isActive) return false;
    if (category !== "all" && item.category !== category) return false;
    const needle = query.trim().toLowerCase();
    if (needle === "") return true;
    return `${item.itemName} ${item.itemCode ?? ""}`.toLowerCase().includes(needle);
  }).sort((left, right) => sort === "nameDesc" ? right.itemName.localeCompare(left.itemName) : left.itemName.localeCompare(right.itemName));
  const selected = layout === "board" ? visible.find((item) => item.id === selectedId) ?? null : null;

  return (
    <section className="flex flex-col gap-3">
      {layout === "list" ? <h2 className="text-lg font-semibold text-foreground">Supply catalogue</h2> : null}
      {layout === "board" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
            <Input aria-label="Search catalogue" className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <select aria-label="Category" className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select aria-label="Status" className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">Active and inactive</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select aria-label="Sort catalogue" className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={sort} onChange={(event) => setSort(event.target.value as "name" | "nameDesc")}>
            <option value="name">Name A to Z</option>
            <option value="nameDesc">Name Z to A</option>
          </select>
        </div>
      ) : null}
      {problem !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {loadError ? <p role="alert">The catalogue could not be loaded. Try again.</p> : null}
      {items === null && !loadError ? <p>Loading the catalogue…</p> : null}
      {items !== null && visible.length === 0 ? <p role="status">No supply items found.</p> : null}
      {items !== null && visible.length > 0 ? (
        <div className={layout === "board" ? "grid min-w-0 gap-4 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)]" : ""}>
        {layout === "board" && selected !== null && !wide ? null : (
        <ul className="flex flex-col gap-2">
          {visible.map((item) => (
            <li key={item.id} className="rounded-2xl border border-[#E2E8F0] bg-white px-3 py-3">
              {layout === "board" ? (
                <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setSelectedId(item.id)}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#DBEAFE] text-[#1D4ED8]"><Package aria-hidden="true" className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{item.itemName}</span>
                    <span className="block truncate text-xs text-[#64748B]">{[item.category, item.unitOfMeasure].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${item.isActive ? "bg-[#D1FAE5] text-[#047857]" : "bg-[#F1F5F9] text-[#475569]"}`}>{item.isActive ? "Active" : "Inactive"}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#64748B]" />
                </button>
              ) : null}
              {layout === "list" ? <p className="font-medium">{item.itemName}</p> : null}
              {layout === "list" ? <p>{item.unitOfMeasure}{item.itemCode ? ` · ${item.itemCode}` : ""}{item.category ? ` · ${item.category}` : ""}{item.isActive ? "" : " · Inactive"}</p> : null}
              {layout === "list" && item.description ? <p>{item.description}</p> : null}
              {layout === "list" && canEdit && editingId === item.id ? (
                <EditSupplyItem
                  sessionId={sessionId}
                  membershipId={membershipId}
                  item={item}
                  onCancel={() => setEditingId(null)}
                  onSaved={() => {
                    setEditingId(null);
                    setProblem(null);
                    notify({
                      variant: "success",
                      title: "Supply item updated successfully",
                      description: "The catalogue item has been updated.",
                    });
                    setLocalRevision((value) => value + 1);
                  }}
                  onFailed={(message) => setProblem(message)}
                />
              ) : null}
              {layout === "list" && canEdit && editingId !== item.id ? (
                <Button type="button" variant="outline" className="mt-2" onClick={() => { setProblem(null); setEditingId(item.id); }}>
                  Edit {item.itemName}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        )}
        {layout === "board" && selected !== null ? (
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <button type="button" className="mb-3 inline-flex min-h-11 items-center text-sm font-medium text-[#047857] xl:hidden" onClick={() => { setSelectedId(null); setConfirmToggle(false); setEditingId(null); }}>
              Back to catalogue
            </button>
            <h3 className="text-lg font-semibold text-[#0F172A]">{selected.itemName}</h3>
            <p className="text-sm text-[#64748B]">{[selected.category, selected.unitOfMeasure, selected.itemCode].filter(Boolean).join(" · ")}</p>
            <p className="mt-2 text-sm text-[#334155]">{selected.isActive ? "Active" : "Inactive"}</p>
            {selected.description ? <p className="mt-2 text-sm text-[#334155]">{selected.description}</p> : null}
            {canEdit ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => { setConfirmToggle(false); setEditingId(selected.id); }}>Edit item</Button>
                {confirmToggle ? (
                  <>
                    <Button type="button" onClick={() => {
                      void saveItem({
                        sessionId,
                        membershipId,
                        itemId: selected.id,
                        itemName: selected.itemName,
                        itemCode: selected.itemCode ?? "",
                        category: selected.category ?? "",
                        unitOfMeasure: selected.unitOfMeasure,
                        description: selected.description ?? "",
                        isActive: !selected.isActive,
                      }).then((result) => {
                        setConfirmToggle(false);
                        if (result === "updated") {
                          notify({
                            variant: "success",
                            title: selected.isActive ? "Supply item deactivated successfully" : "Supply item activated successfully",
                            description: selected.isActive ? `${selected.itemName} is now inactive.` : `${selected.itemName} is now active.`,
                          });
                          setLocalRevision((value) => value + 1);
                        } else setProblem("The catalogue item could not be updated.");
                      });
                    }}>{selected.isActive ? "Confirm deactivate" : "Confirm activate"}</Button>
                    <Button type="button" variant="outline" onClick={() => setConfirmToggle(false)}>Cancel</Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" onClick={() => setConfirmToggle(true)}>{selected.isActive ? "Deactivate" : "Activate"}</Button>
                )}
              </div>
            ) : null}
            {canEdit && editingId === selected.id ? (
              <EditSupplyItem
                sessionId={sessionId}
                membershipId={membershipId}
                item={selected}
                onCancel={() => setEditingId(null)}
                onSaved={() => {
                  setEditingId(null);
                  setProblem(null);
                  notify({
                    variant: "success",
                    title: "Supply item updated successfully",
                    description: "The catalogue item has been updated.",
                  });
                  setLocalRevision((value) => value + 1);
                }}
                onFailed={(message) => setProblem(message)}
              />
            ) : null}
          </article>
        ) : null}
        </div>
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

async function loadCatalogue(sessionId: string, membershipId: string, includeInactive: boolean): Promise<{ items: CatalogueItem[] } | { error: true }> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/supplies/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, includeInactive }),
    });
    const payload = (await response.json()) as { outcome?: unknown; items?: CatalogueItem[] };
    if (payload.outcome !== "listed" || !Array.isArray(payload.items)) return { error: true };
    return { items: payload.items };
  } catch {
    return { error: true };
  }
}
