import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type EquipmentRow = {
  id: string;
  siteId: string;
  siteName: string;
  equipmentName: string;
  assetTag: string | null;
  serialNumber: string | null;
  brand: string | null;
  model: string | null;
  notes: string | null;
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
  const [sites, setSites] = useState<Array<{ id: string; siteName: string; status: string }>>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const { notify } = usePageNotification();
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadEquipment(sessionId, membershipId).then((equipment) => {
      if (!cancelled) setRows(equipment);
    });
    void loadSites(sessionId, membershipId).then((choices) => {
      if (!cancelled) setSites(choices.filter((site) => site.status === "ACTIVE"));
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
      {problem !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {rows !== null && rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-md border border-border px-3 py-2">
              <p className="font-medium">{row.equipmentName}</p>
              <p>{row.siteName}{row.assetTag ? ` · ${row.assetTag}` : ""}</p>
              <p>{conditionLabels[row.conditionStatus] ?? row.conditionStatus}</p>
              <p>Permanent code {row.labelId}</p>
              {editingId === row.id ? (
                <EditEquipment
                  sessionId={sessionId}
                  membershipId={membershipId}
                  row={row}
                  onCancel={() => setEditingId(null)}
                  onSaved={(saved) => {
                    setRows((current) => current?.map((item) => item.id === saved.id ? { ...item, ...saved } : item) ?? null);
                    setEditingId(null);
                    notify({
                      variant: "success",
                      title: "Equipment information updated",
                      description: "Equipment updated. The permanent code is unchanged.",
                    });
                  }}
                />
              ) : reprintingId === row.id ? (
                <ReprintEquipment
                  sessionId={sessionId}
                  membershipId={membershipId}
                  equipmentId={row.id}
                  onCancel={() => setReprintingId(null)}
                  onReprinted={() => {
                    setReprintingId(null);
                    notify({
                      variant: "success",
                      title: "Equipment information updated",
                      description: "The permanent code was not replaced. Reprint recorded.",
                    });
                  }}
                />
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => { setReprintingId(null); setEditingId(row.id); }}>
                    Edit {row.equipmentName}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => { setEditingId(null); setReprintingId(row.id); }}>
                    Reprint {row.equipmentName}
                  </Button>
                  <MoveEquipment
                    sessionId={sessionId}
                    membershipId={membershipId}
                    row={row}
                    sites={sites.filter((site) => site.id !== row.siteId)}
                    onMoved={(site) => {
                      setProblem(null);
                      setRows((current) => current?.map((item) => item.id === row.id ? { ...item, siteId: site.id, siteName: site.siteName } : item) ?? null);
                      notify({
                        variant: "success",
                        title: "Equipment information updated",
                        description: "The equipment moved. The permanent code is unchanged.",
                      });
                    }}
                    onFailed={() => setProblem("The equipment could not be moved.")}
                  />
                  {row.conditionStatus === "RETIRED" ? null : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setProblem(null);
                        void retireItem({ sessionId, membershipId, equipmentId: row.id }).then((result) => {
                          if (result !== "retired") {
                            setProblem("The equipment could not be retired.");
                            return;
                          }
                          setRows((current) => current?.map((item) => item.id === row.id ? { ...item, conditionStatus: "RETIRED" } : item) ?? null);
                          notify({
                            variant: "success",
                            title: "Equipment information updated",
                            description: "The equipment is retired. Its fault history remains.",
                          });
                        });
                      }}
                    >
                      Retire {row.equipmentName}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function EditEquipment({
  sessionId,
  membershipId,
  row,
  onCancel,
  onSaved,
}: {
  sessionId: string;
  membershipId: string;
  row: EquipmentRow;
  onCancel: () => void;
  onSaved: (row: Pick<EquipmentRow, "id" | "equipmentName" | "serialNumber" | "brand" | "model" | "notes">) => void;
}) {
  const [equipmentName, setEquipmentName] = useState(row.equipmentName);
  const [serialNumber, setSerialNumber] = useState(row.serialNumber ?? "");
  const [brand, setBrand] = useState(row.brand ?? "");
  const [model, setModel] = useState(row.model ?? "");
  const [notes, setNotes] = useState(row.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"equipment" | "missing" | "failed" | null>(null);

  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || equipmentName.trim() === "") return;
        setSaving(true);
        setError(null);
        void saveEquipment({ sessionId, membershipId, equipmentId: row.id, equipmentName, serialNumber, brand, model, notes }).then((result) => {
          setSaving(false);
          if (result !== "updated") {
            setError(result);
            return;
          }
          onSaved({
            id: row.id,
            equipmentName: equipmentName.trim(),
            serialNumber: serialNumber.trim() === "" ? null : serialNumber.trim(),
            brand: brand.trim() === "" ? null : brand.trim(),
            model: model.trim() === "" ? null : model.trim(),
            notes: notes.trim() === "" ? null : notes.trim(),
          });
        });
      }}
    >
      <Label htmlFor={`equipment-name-${row.id}`}>Equipment name</Label>
      <Input id={`equipment-name-${row.id}`} value={equipmentName} disabled={saving} onChange={(event) => setEquipmentName(event.target.value)} />
      <Label htmlFor={`equipment-serial-${row.id}`}>Serial number</Label>
      <Input id={`equipment-serial-${row.id}`} value={serialNumber} disabled={saving} onChange={(event) => setSerialNumber(event.target.value)} />
      <Label htmlFor={`equipment-brand-${row.id}`}>Brand</Label>
      <Input id={`equipment-brand-${row.id}`} value={brand} disabled={saving} onChange={(event) => setBrand(event.target.value)} />
      <Label htmlFor={`equipment-model-${row.id}`}>Model</Label>
      <Input id={`equipment-model-${row.id}`} value={model} disabled={saving} onChange={(event) => setModel(event.target.value)} />
      <Label htmlFor={`equipment-notes-${row.id}`}>Notes</Label>
      <Input id={`equipment-notes-${row.id}`} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} />
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {error === "equipment" ? "The equipment needs a name." : error === "missing" ? "That equipment is not available." : "The equipment could not be updated."}
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || equipmentName.trim() === ""}>
          {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
          <span>{saving ? "Saving…" : "Save equipment"}</span>
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function ReprintEquipment({
  sessionId,
  membershipId,
  equipmentId,
  onCancel,
  onReprinted,
}: {
  sessionId: string;
  membershipId: string;
  equipmentId: string;
  onCancel: () => void;
  onReprinted: () => void;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"reason" | "missing" | "failed" | null>(null);

  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || reason.trim() === "") return;
        setSaving(true);
        setError(null);
        void reprintLabel({ sessionId, membershipId, equipmentId, reason }).then((result) => {
          setSaving(false);
          if (result !== "reprinted") {
            setError(result);
            return;
          }
          onReprinted();
        });
      }}
    >
      <Label htmlFor={`reprint-reason-${equipmentId}`}>Reprint reason</Label>
      <Input id={`reprint-reason-${equipmentId}`} value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} />
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {error === "reason" ? "A reprint needs a reason." : error === "missing" ? "That equipment is not available." : "The label could not be reprinted."}
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || reason.trim() === ""}>
          {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
          <span>{saving ? "Saving…" : "Record reprint"}</span>
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function MoveEquipment({
  sessionId,
  membershipId,
  row,
  sites,
  onMoved,
  onFailed,
}: {
  sessionId: string;
  membershipId: string;
  row: EquipmentRow;
  sites: Array<{ id: string; siteName: string }>;
  onMoved: (site: { id: string; siteName: string }) => void;
  onFailed: () => void;
}) {
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const selected = sites.find((site) => site.id === siteId) ?? sites[0];
  if (selected === undefined) return null;
  return (
    <>
      <Label className="sr-only" htmlFor={`move-${row.id}`}>Move {row.equipmentName} to</Label>
      <select id={`move-${row.id}`} className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={selected.id} disabled={saving} onChange={(event) => setSiteId(event.target.value)}>
        {sites.map((site) => <option key={site.id} value={site.id}>{site.siteName}</option>)}
      </select>
      <Button
        type="button"
        variant="outline"
        disabled={saving}
        onClick={() => {
          setSaving(true);
          void transferItem({ sessionId, membershipId, equipmentId: row.id, siteId: selected.id }).then((result) => {
            setSaving(false);
            if (result !== "transferred") {
              onFailed();
              return;
            }
            onMoved(selected);
          });
        }}
      >
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : `Move ${row.equipmentName}`}</span>
      </Button>
    </>
  );
}

async function transferItem(input: {
  sessionId: string;
  membershipId: string;
  equipmentId: string;
  siteId: string;
}): Promise<"transferred" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/equipment/transfer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "transferred" ? "transferred" : "failed";
}

async function loadSites(sessionId: string, membershipId: string): Promise<Array<{ id: string; siteName: string; status: string }>> {
  const response = await fetch(`${shell.apiBaseUrl}/sites/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { sites?: Array<{ id: string; siteName: string; status: string }> };
  return Array.isArray(payload.sites) ? payload.sites : [];
}

async function retireItem(input: {
  sessionId: string;
  membershipId: string;
  equipmentId: string;
}): Promise<"retired" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/equipment/retire`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "retired" ? "retired" : "failed";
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

async function saveEquipment(input: {
  sessionId: string;
  membershipId: string;
  equipmentId: string;
  equipmentName: string;
  serialNumber: string;
  brand: string;
  model: string;
  notes: string;
}): Promise<"updated" | "equipment" | "missing" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/equipment/update`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "updated") return "updated";
  if (payload.error === "equipment" || payload.error === "missing") return payload.error;
  return "failed";
}

async function reprintLabel(input: {
  sessionId: string;
  membershipId: string;
  equipmentId: string;
  reason: string;
}): Promise<"reprinted" | "reason" | "missing" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/equipment/reprint`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; token?: unknown; error?: unknown };
  if (payload.outcome === "reprinted" && payload.token === undefined) return "reprinted";
  if (payload.error === "reason" || payload.error === "missing") return payload.error;
  return "failed";
}
