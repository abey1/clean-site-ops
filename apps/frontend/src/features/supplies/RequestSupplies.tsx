import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type SiteChoice = { id: string; siteName: string };
type CatalogueItem = { id: string; itemName: string; unitOfMeasure: string };

export function RequestSupplies({
  sessionId,
  membershipId,
  initialSiteId,
}: {
  sessionId: string;
  membershipId: string;
  initialSiteId?: string | null;
}) {
  const [sites, setSites] = useState<SiteChoice[]>([]);
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [siteId, setSiteId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadSites(sessionId, membershipId), loadCatalogue(sessionId, membershipId)]).then(([siteRows, itemRows]) => {
      if (cancelled) return;
      setSites(siteRows);
      setSiteId((current) => current || (initialSiteId && siteRows.some((site) => site.id === initialSiteId) ? initialSiteId : siteRows[0]?.id) || "");
      setItems(itemRows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, initialSiteId]);

  const chosen = items.flatMap((item) => {
    const quantity = quantities[item.id]?.trim() ?? "";
    return quantity === "" ? [] : [{ supplyItemId: item.id, quantity }];
  });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || siteId === "" || chosen.length === 0) return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void submitRequest({ sessionId, membershipId, siteId, lines: chosen }).then((result) => {
          setSaving(false);
          if (result !== "submitted") {
            setError(result === "site" ? "That site is not available for a request." : "The request needs a quantity of an active catalogue item.");
            return;
          }
          setQuantities({});
          setNotice("The supply request has been submitted.");
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Request supplies</h2>
      <Label htmlFor="request-site">Site</Label>
      <select id="request-site" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={siteId} disabled={saving || sites.length === 0} onChange={(event) => setSiteId(event.target.value)}>
        {sites.length === 0 ? <option value="">No assigned site</option> : null}
        {sites.map((site) => <option key={site.id} value={site.id}>{site.siteName}</option>)}
      </select>
      {items.length === 0 ? <p role="status">No active catalogue items.</p> : null}
      {items.map((item) => (
        <div key={item.id} className="flex flex-col gap-2">
          <Label htmlFor={`request-qty-${item.id}`}>{item.itemName} ({item.unitOfMeasure})</Label>
          <Input
            id={`request-qty-${item.id}`}
            inputMode="decimal"
            value={quantities[item.id] ?? ""}
            disabled={saving}
            onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
          />
        </div>
      ))}
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || siteId === "" || chosen.length === 0}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Submit request"}</span>
      </Button>
    </form>
  );
}

async function loadSites(sessionId: string, membershipId: string): Promise<SiteChoice[]> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/request-sites`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { sites?: SiteChoice[] };
  return Array.isArray(payload.sites) ? payload.sites : [];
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

async function submitRequest(input: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  lines: Array<{ supplyItemId: string; quantity: string }>;
}): Promise<"submitted" | "site" | "item"> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "submitted") return "submitted";
  return payload.error === "site" ? "site" : "item";
}
