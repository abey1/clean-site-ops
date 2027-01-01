import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type SiteChoice = { id: string; siteName: string; status: string };

export function RegisterEquipment({
  sessionId,
  membershipId,
  onRegistered,
}: {
  sessionId: string;
  membershipId: string;
  onRegistered?: () => void;
}) {
  const [sites, setSites] = useState<SiteChoice[]>([]);
  const [siteId, setSiteId] = useState("");
  const [equipmentName, setEquipmentName] = useState("");
  const [assetTag, setAssetTag] = useState("");
  const [saving, setSaving] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<"equipment" | "site" | "failed" | null>(null);
  const { notify } = usePageNotification();

  useEffect(() => {
    let cancelled = false;
    void loadSites(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      const active = rows.filter((site) => site.status === "ACTIVE");
      setSites(active);
      setSiteId((current) => current || active[0]?.id || "");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || equipmentName.trim() === "" || siteId === "") return;
        setSaving(true);
        setToken(null);
        setError(null);
        void register({ sessionId, membershipId, siteId, equipmentName, assetTag }).then((result) => {
          setSaving(false);
          if (result === "equipment" || result === "site" || result === "failed") {
            setError(result);
            return;
          }
          setToken(result);
          setEquipmentName("");
          setAssetTag("");
          notify({
            variant: "success",
            title: "Equipment registered successfully",
            description: "Print the permanent code now. It is shown once below.",
          });
          onRegistered?.();
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Register equipment</h2>
      <Label htmlFor="equipment-site">Site</Label>
      <select id="equipment-site" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={siteId} disabled={saving || sites.length === 0} onChange={(event) => setSiteId(event.target.value)}>
        {sites.length === 0 ? <option value="">No active site</option> : null}
        {sites.map((site) => <option key={site.id} value={site.id}>{site.siteName}</option>)}
      </select>
      <Label htmlFor="equipment-name">Equipment name</Label>
      <Input id="equipment-name" value={equipmentName} disabled={saving} onChange={(event) => setEquipmentName(event.target.value)} />
      <Label htmlFor="equipment-tag">Asset tag</Label>
      <Input id="equipment-tag" value={assetTag} disabled={saving} onChange={(event) => setAssetTag(event.target.value)} />
      {token !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>Equipment registered. Print this code now. It is shown once: {token}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {error === "equipment" ? "The equipment needs a name, and an asset tag cannot be used twice." : error === "site" ? "Choose an active site you can manage." : "The equipment could not be registered."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || equipmentName.trim() === "" || siteId === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Register equipment"}</span>
      </Button>
    </form>
  );
}

async function loadSites(sessionId: string, membershipId: string): Promise<SiteChoice[]> {
  const response = await fetch(`${shell.apiBaseUrl}/sites/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { sites?: SiteChoice[] };
  return Array.isArray(payload.sites) ? payload.sites : [];
}

async function register(input: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  equipmentName: string;
  assetTag: string;
}): Promise<string | "equipment" | "site" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/equipment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; token?: unknown; error?: unknown };
  if (payload.outcome === "registered" && typeof payload.token === "string") return payload.token;
  if (payload.error === "equipment" || payload.error === "site") return payload.error;
  return "failed";
}
