import { useState } from "react";
import { AlertCircle, CheckCircle2, ClipboardCheck, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type StartError = "label" | "site" | "template" | "failed";

export function StartInspection({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<StartError | null>(null);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || token.trim() === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void start({ sessionId, membershipId, token: token.trim() }).then((result) => {
          setSaving(false);
          if ("error" in result) {
            setError(result.error);
            return;
          }
          setToken("");
          setNotice(`The inspection has started at ${result.siteName} using ${result.templateName}.`);
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Start an inspection</h2>
      <Label htmlFor="inspection-site-code">Site code</Label>
      <Input id="inspection-site-code" name="inspectionSiteCode" autoComplete="off" spellCheck={false} value={token} disabled={saving} onChange={(event) => setToken(event.target.value)} />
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
            {error === "label" ? "That site code cannot start an inspection." : error === "site" ? "You are not the supervisor for that site." : error === "template" ? "That site has no active inspection template." : "The inspection could not be started."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || token.trim() === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <ClipboardCheck aria-hidden="true" />}
        <span>{saving ? "Starting…" : "Start inspection"}</span>
      </Button>
    </form>
  );
}

async function start(input: {
  sessionId: string;
  membershipId: string;
  token: string;
}): Promise<{ siteName: string; templateName: string } | { error: StartError }> {
  const response = await fetch(`${shell.apiBaseUrl}/inspections/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; siteName?: unknown; templateName?: unknown; error?: unknown };
  if (payload.outcome === "started" && typeof payload.siteName === "string" && typeof payload.templateName === "string") {
    return { siteName: payload.siteName, templateName: payload.templateName };
  }
  if (payload.error === "label" || payload.error === "site" || payload.error === "template") return { error: payload.error };
  return { error: "failed" };
}
