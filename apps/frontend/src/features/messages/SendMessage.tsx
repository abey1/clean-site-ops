import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type OpenConversation = { conversationId: string; colleagueName: string };

export function SendMessage({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [conversations, setConversations] = useState<OpenConversation[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [conversationId, setConversationId] = useState("");
  const [messageText, setMessageText] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"conversation" | "text" | "failed" | null>(null);

  useEffect(() => {
    const refreshList = () => setRefresh((current) => current + 1);
    window.addEventListener("conversation-opened", refreshList);
    return () => window.removeEventListener("conversation-opened", refreshList);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadConversations(sessionId, membershipId).then((rows) => {
      if (cancelled) return;
      setConversations(rows);
      setConversationId((current) => rows.some((row) => row.conversationId === current) ? current : rows[0]?.conversationId || "");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refresh]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || conversationId === "" || messageText.trim() === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void send({ sessionId, membershipId, conversationId, messageText }).then(async (result) => {
          setSaving(false);
          if (result !== "sent") {
            setError(result);
            return;
          }
          setNotice("The message is sent.");
          window.dispatchEvent(new Event("message-sent"));
          setMessageText("");
          setConversations(await loadConversations(sessionId, membershipId));
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Send a message</h2>
      {conversations.length === 0 ? <p className="text-sm text-muted-foreground">No conversation is open.</p> : null}
      {conversations.length > 0 ? (
        <>
          <Label htmlFor="message-conversation">Conversation</Label>
          <select id="message-conversation" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={conversationId} disabled={saving} onChange={(event) => setConversationId(event.target.value)}>
            {conversations.map((conversation) => <option key={conversation.conversationId} value={conversation.conversationId}>{conversation.colleagueName}</option>)}
          </select>
          <Label htmlFor="message-text">Message</Label>
          <Input id="message-text" value={messageText} disabled={saving} onChange={(event) => setMessageText(event.target.value)} />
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
          <AlertDescription>{error === "text" ? "Write a message." : error === "conversation" ? "That conversation is not available." : "The message could not be sent."}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || conversationId === "" || messageText.trim() === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Sending…" : "Send message"}</span>
      </Button>
    </form>
  );
}

async function loadConversations(sessionId: string, membershipId: string): Promise<OpenConversation[]> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/open`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { conversations?: OpenConversation[] };
  return Array.isArray(payload.conversations) ? payload.conversations : [];
}

async function send(input: {
  sessionId: string;
  membershipId: string;
  conversationId: string;
  messageText: string;
}): Promise<"sent" | "conversation" | "text" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "sent") return "sent";
  if (payload.error === "conversation" || payload.error === "text") return payload.error;
  return "failed";
}
