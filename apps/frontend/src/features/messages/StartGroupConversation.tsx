import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type Colleague = { userId: string; name: string };

export function StartGroupConversation({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"group" | "colleague" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadColleagues(sessionId, membershipId).then((rows) => {
      if (!cancelled) setColleagues(rows);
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
        if (saving || selected.length < 2) return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void openGroup({ sessionId, membershipId, colleagueUserIds: selected }).then((result) => {
          setSaving(false);
          if (result !== "opened") {
            setError(result);
            return;
          }
          setNotice("The group conversation is open.");
          window.dispatchEvent(new Event("conversation-opened"));
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Start a group conversation</h2>
      {colleagues.length < 2 ? <p className="text-sm text-muted-foreground">Two colleagues are needed for a group.</p> : null}
      {colleagues.length >= 2 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-foreground">Colleagues</legend>
          {colleagues.map((colleague) => (
            <Label key={colleague.userId} className="flex items-center gap-2 font-normal">
              <input
                type="checkbox"
                value={colleague.userId}
                checked={selected.includes(colleague.userId)}
                disabled={saving}
                onChange={(event) => {
                  setSelected((current) => event.target.checked
                    ? [...current, colleague.userId]
                    : current.filter((id) => id !== colleague.userId));
                }}
              />
              <span>{colleague.name}</span>
            </Label>
          ))}
        </fieldset>
      ) : null}
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error === "group" ? "Choose at least two colleagues." : error === "colleague" ? "One of those colleagues is not available." : "The group conversation could not be opened."}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || selected.length < 2}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Opening…" : "Start group"}</span>
      </Button>
    </form>
  );
}

async function loadColleagues(sessionId: string, membershipId: string): Promise<Colleague[]> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/colleagues`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { colleagues?: Colleague[] };
  return Array.isArray(payload.colleagues) ? payload.colleagues : [];
}

async function openGroup(input: {
  sessionId: string;
  membershipId: string;
  colleagueUserIds: string[];
}): Promise<"opened" | "group" | "colleague" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/group`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "opened") return "opened";
  if (payload.error === "group" || payload.error === "colleague") return payload.error;
  return "failed";
}
