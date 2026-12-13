import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type SiteChoice = { id: string; siteName: string; status: string };
type ChecklistItem = { itemLabel: string; expectedStandard: string };

export function IssueInspectionTemplate({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [sites, setSites] = useState<SiteChoice[]>([]);
  const [siteId, setSiteId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<ChecklistItem[]>([{ itemLabel: "", expectedStandard: "" }]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"template" | "site" | "missing" | "active" | "failed" | null>(null);
  const ready = templateName.trim() !== "" && siteId !== "" && items.some((item) => item.itemLabel.trim() !== "");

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
        if (saving || !ready) return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void issueVersion({
          sessionId,
          membershipId,
          siteId,
          templateName,
          description,
          items: items.filter((item) => item.itemLabel.trim() !== ""),
        }).then((result) => {
          setSaving(false);
          if (result !== "issued") {
            setError(result);
            return;
          }
          setNotice("The new inspection template version is saved.");
          setTemplateName("");
          setDescription("");
          setItems([{ itemLabel: "", expectedStandard: "" }]);
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Issue a new template version</h2>
      <Label htmlFor="version-site">Site</Label>
      <select id="version-site" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={siteId} disabled={saving || sites.length === 0} onChange={(event) => setSiteId(event.target.value)}>
        {sites.length === 0 ? <option value="">No active site</option> : null}
        {sites.map((site) => <option key={site.id} value={site.id}>{site.siteName}</option>)}
      </select>
      <Label htmlFor="version-name">Template name</Label>
      <Input id="version-name" value={templateName} disabled={saving} onChange={(event) => setTemplateName(event.target.value)} />
      <Label htmlFor="version-description">Description</Label>
      <Input id="version-description" value={description} disabled={saving} onChange={(event) => setDescription(event.target.value)} />
      {items.map((item, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Label htmlFor={`version-item-${index}`}>Checklist item {index + 1}</Label>
          <Input id={`version-item-${index}`} value={item.itemLabel} disabled={saving} onChange={(event) => setItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, itemLabel: event.target.value } : row))} />
          <Label htmlFor={`version-standard-${index}`}>Expected standard</Label>
          <Input id={`version-standard-${index}`} value={item.expectedStandard} disabled={saving} onChange={(event) => setItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, expectedStandard: event.target.value } : row))} />
        </div>
      ))}
      <Button type="button" variant="outline" disabled={saving || items.length >= 40} onClick={() => setItems((current) => [...current, { itemLabel: "", expectedStandard: "" }])}>
        Add checklist item
      </Button>
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {error === "missing" ? "Save the first template before issuing a new version." : error === "active" ? "That site already has another active inspection template." : error === "site" ? "That site is not available." : error === "template" ? "The new version needs a name and a checklist item." : "The new template version could not be saved."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || !ready}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save new version"}</span>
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

async function issueVersion(input: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  templateName: string;
  description: string;
  items: ChecklistItem[];
}): Promise<"issued" | "template" | "site" | "missing" | "active" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/templates/version`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "issued") return "issued";
  if (payload.error === "template" || payload.error === "site" || payload.error === "missing" || payload.error === "active") return payload.error;
  return "failed";
}
