import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type Colleague = { userId: string; name: string; role: string };

export function StartConversation({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [colleagueUserId, setColleagueUserId] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"self" | "colleague" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadColleagues(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      setColleagues(rows);
      setColleagueUserId((current) => current || rows[0]?.userId || "");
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
        if (saving || colleagueUserId === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void openConversation({ sessionId, membershipId, colleagueUserId }).then((result) => {
          setSaving(false);
          if (result !== "opened") {
            setError(result);
            return;
          }
          setNotice("The conversation is open.");
          window.dispatchEvent(new Event("conversation-opened"));
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Start a conversation</h2>
      {colleagues.length === 0 ? <p className="text-sm text-muted-foreground">No colleague is available.</p> : null}
      {colleagues.length > 0 ? (
        <>
          <Label htmlFor="conversation-colleague">Colleague</Label>
          <select id="conversation-colleague" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={colleagueUserId} disabled={saving} onChange={(event) => setColleagueUserId(event.target.value)}>
            {colleagues.map((colleague) => <option key={colleague.userId} value={colleague.userId}>{colleague.name}</option>)}
          </select>
        </>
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
          <AlertDescription>{error === "colleague" ? "That colleague is not available." : error === "self" ? "Choose another person." : "The conversation could not be opened."}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || colleagueUserId === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Opening…" : "Open conversation"}</span>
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

async function openConversation(input: {
  sessionId: string;
  membershipId: string;
  colleagueUserId: string;
}): Promise<"opened" | "self" | "colleague" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/direct`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "opened") return "opened";
  if (payload.error === "self" || payload.error === "colleague") return payload.error;
  return "failed";
}
