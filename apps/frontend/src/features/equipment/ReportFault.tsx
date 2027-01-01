import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { preparePhotograph } from "../photographs/prepare-photograph";
import { browserStorageUrl, shell } from "../../shell";

type EquipmentChoice = { id: string; siteId?: string; siteName: string; equipmentName: string };

export function ReportFault({
  sessionId,
  membershipId,
  siteId,
}: {
  sessionId: string;
  membershipId: string;
  siteId?: string | null;
}) {
  const [equipment, setEquipment] = useState<EquipmentChoice[]>([]);
  const [equipmentId, setEquipmentId] = useState("");
  const [faultTitle, setFaultTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("");
  const [photographs, setPhotographs] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"reported" | "count" | "equipment" | "fault" | "photograph" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadEquipment(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      const visible = siteId ? rows.filter((row) => row.siteId === siteId) : rows;
      setEquipment(visible);
      setEquipmentId((current) => current || visible[0]?.id || "");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, siteId]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || faultTitle.trim() === "" || description.trim() === "" || equipmentId === "") return;
        if (photographs.length > 3) {
          setNotice("count");
          return;
        }
        setSaving(true);
        setNotice(null);
        void sendFault({ sessionId, membershipId, equipmentId, faultTitle, description, severity, photographs }).then((result) => {
          setSaving(false);
          setNotice(result);
          if (result === "reported") {
            setFaultTitle("");
            setDescription("");
            setSeverity("");
            setPhotographs([]);
          }
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Report damaged equipment</h2>
      <Label htmlFor="fault-equipment">Equipment</Label>
      <select id="fault-equipment" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={equipmentId} disabled={saving || equipment.length === 0} onChange={(event) => setEquipmentId(event.target.value)}>
        {equipment.length === 0 ? <option value="">No assigned equipment</option> : null}
        {equipment.map((item) => <option key={item.id} value={item.id}>{item.equipmentName} · {item.siteName}</option>)}
      </select>
      <Label htmlFor="fault-title">Fault</Label>
      <Input id="fault-title" value={faultTitle} disabled={saving} onChange={(event) => setFaultTitle(event.target.value)} />
      <Label htmlFor="fault-description">Description</Label>
      <textarea id="fault-description" value={description} disabled={saving} onChange={(event) => setDescription(event.target.value)} className="min-h-20 rounded-md border border-input bg-input-background px-3.5 py-2 text-base" />
      <Label htmlFor="fault-severity">Severity</Label>
      <select id="fault-severity" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={severity} disabled={saving} onChange={(event) => setSeverity(event.target.value)}>
        <option value="">Not set</option>
        <option value="LOW">Low</option>
        <option value="MEDIUM">Medium</option>
        <option value="HIGH">High</option>
      </select>
      <Label htmlFor="fault-photos">Photographs</Label>
      <input
        id="fault-photos"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={saving}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          setPhotographs(files);
          setNotice(files.length > 3 ? "count" : null);
        }}
      />
      {notice === "reported" ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>The fault has been reported.</AlertDescription>
        </Alert>
      ) : null}
      {notice !== null && notice !== "reported" ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {notice === "count"
              ? "Only three photographs can be added."
              : notice === "equipment"
                ? "Choose equipment from a site assigned to you."
                : notice === "fault"
                  ? "The fault needs a title and a description."
                  : notice === "photograph"
                    ? "The fault was reported. A photograph could not be uploaded."
                    : "The fault could not be reported."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || faultTitle.trim() === "" || description.trim() === "" || equipmentId === "" || photographs.length > 3}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Report fault"}</span>
      </Button>
    </form>
  );
}

async function loadEquipment(sessionId: string, membershipId: string): Promise<EquipmentChoice[]> {
  const response = await fetch(`${shell.apiBaseUrl}/faults/equipment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { equipment?: EquipmentChoice[] };
  return Array.isArray(payload.equipment) ? payload.equipment : [];
}

async function sendFault(input: {
  sessionId: string;
  membershipId: string;
  equipmentId: string;
  faultTitle: string;
  description: string;
  severity: string;
  photographs: File[];
}): Promise<"reported" | "equipment" | "fault" | "photograph" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/faults`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: input.sessionId,
      membershipId: input.membershipId,
      equipmentId: input.equipmentId,
      faultTitle: input.faultTitle,
      description: input.description,
      severity: input.severity,
    }),
  });
  const created = (await response.json()) as { outcome?: unknown; faultId?: unknown; error?: unknown };
  if (created.outcome !== "reported" || typeof created.faultId !== "string") {
    if (created.error === "equipment" || created.error === "fault") return created.error;
    return "failed";
  }
  for (const file of input.photographs) {
    const prepared = await preparePhotograph(file, shell.apiBaseUrl);
    if ("error" in prepared) return "photograph";
    const authorised = await fetch(`${shell.apiBaseUrl}/faults/photograph`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: input.sessionId, membershipId: input.membershipId, faultId: created.faultId }),
    });
    const upload = (await authorised.json()) as { outcome?: unknown; attachmentId?: unknown; uploadUrl?: unknown };
    if (upload.outcome !== "authorised" || typeof upload.uploadUrl !== "string" || typeof upload.attachmentId !== "string") return "photograph";
    const stored = await fetch(browserStorageUrl(upload.uploadUrl), {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/webp" },
      body: prepared.photograph.blob,
    });
    if (!stored.ok) return "photograph";
    await fetch(`${shell.apiBaseUrl}/faults/photograph/ready`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: input.sessionId,
        membershipId: input.membershipId,
        faultId: created.faultId,
        attachmentId: upload.attachmentId,
      }),
    });
  }
  return "reported";
}
