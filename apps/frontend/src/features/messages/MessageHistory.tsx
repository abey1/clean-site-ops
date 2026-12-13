import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";

type VisibleMessage = { messageId: string; messageText: string; senderName: string; mine: boolean; canEdit: boolean; deleted: boolean };
type VisibleConversation = { conversationId: string; colleagueName: string; hasUnseenMessage: boolean; messages: VisibleMessage[] };

export function MessageHistory({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [conversations, setConversations] = useState<VisibleConversation[]>([]);
  const [opened, setOpened] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void loadHistory(sessionId, membershipId).then(async (rows) => {
        if (cancelled) return;
        setConversations(rows);
        const openedIds: string[] = [];
        for (const row of rows) {
          if (await markRead(sessionId, membershipId, row.conversationId)) openedIds.push(row.conversationId);
        }
        if (!cancelled) setOpened(openedIds);
      });
    };
    load();
    window.addEventListener("conversation-opened", load);
    window.addEventListener("message-sent", load);
    window.addEventListener("message-delivered", load);
    return () => {
      cancelled = true;
      window.removeEventListener("conversation-opened", load);
      window.removeEventListener("message-sent", load);
      window.removeEventListener("message-delivered", load);
    };
  }, [sessionId, membershipId]);

  useEffect(() => {
    let closed = false;
    let socket: WebSocket | null = null;
    let timer = 0;
    const connect = () => {
      let acknowledged = false;
      socket = new WebSocket(`${shell.apiBaseUrl.replace(/^http/, "ws")}/conversations/live`);
      socket.addEventListener("open", () => {
        socket?.send(JSON.stringify({ sessionId, membershipId }));
      });
      socket.addEventListener("message", () => {
        acknowledged = true;
        if (!closed) window.dispatchEvent(new Event("message-delivered"));
      });
      socket.addEventListener("close", () => {
        if (closed) return;
        if (acknowledged) window.dispatchEvent(new Event("message-delivered"));
        timer = window.setTimeout(connect, 1000);
      });
    };
    connect();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      socket?.close();
    };
  }, [sessionId, membershipId]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Messages</h2>
      <SearchMessages sessionId={sessionId} membershipId={membershipId} />
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {conversations.length === 0 ? <p className="text-sm text-muted-foreground">No conversation is open.</p> : null}
      {conversations.map((conversation) => (
        <article key={conversation.conversationId} className="rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">{conversation.colleagueName}</p>
          {conversation.hasUnseenMessage && !opened.includes(conversation.conversationId) ? <p className="text-sm text-muted-foreground">Unseen</p> : null}
          {opened.includes(conversation.conversationId) ? <p className="text-sm text-muted-foreground">This conversation is open.</p> : null}
          <HideConversation
            sessionId={sessionId}
            membershipId={membershipId}
            conversationId={conversation.conversationId}
            onHidden={() => setNotice("The conversation is hidden.")}
          />
          {conversation.messages.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}
          <ul className="mt-2 flex flex-col gap-1">
            {conversation.messages.map((message) => (
              <li key={message.messageId} className="text-sm text-foreground">
                <p>{message.senderName}: {message.deleted ? "This message was deleted." : message.messageText}</p>
                {message.canEdit ? (
                  <>
                    <EditMessage sessionId={sessionId} membershipId={membershipId} messageId={message.messageId} messageText={message.messageText} />
                    <DeleteMessage sessionId={sessionId} membershipId={membershipId} messageId={message.messageId} />
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}

function SearchMessages({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [matches, setMatches] = useState<Array<{ messageId: string; messageText: string; colleagueName: string }> | null>(null);
  const [error, setError] = useState<"text" | "failed" | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || query.trim() === "") return;
        setSaving(true);
        setError(null);
        void runSearch({ sessionId, membershipId, query }).then((result) => {
          setSaving(false);
          if (result === "text" || result === "failed") {
            setMatches(null);
            setError(result);
            return;
          }
          setMatches(result);
        });
      }}
    >
      <Input aria-label="Search messages" value={query} disabled={saving} onChange={(event) => setQuery(event.target.value)} />
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error === "text" ? "Write a search." : "The messages could not be searched."}</AlertDescription>
        </Alert>
      ) : null}
      {matches !== null && matches.length === 0 ? <p className="text-sm text-muted-foreground">No message matches.</p> : null}
      {matches !== null && matches.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {matches.map((match) => (
            <li key={match.messageId} className="text-sm text-foreground">{match.colleagueName}: {match.messageText}</li>
          ))}
        </ul>
      ) : null}
      <Button type="submit" disabled={saving || query.trim() === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Searching…" : "Search messages"}</span>
      </Button>
    </form>
  );
}

async function runSearch(input: {
  sessionId: string;
  membershipId: string;
  query: string;
}): Promise<Array<{ messageId: string; messageText: string; colleagueName: string }> | "text" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; matches?: Array<{ messageId?: unknown; messageText?: unknown; colleagueName?: unknown }>; error?: unknown };
  if (payload.outcome !== "listed" || !Array.isArray(payload.matches)) return payload.error === "text" ? "text" : "failed";
  return payload.matches.flatMap((match) =>
    typeof match.messageId === "string" && typeof match.messageText === "string" && typeof match.colleagueName === "string"
      ? [{ messageId: match.messageId, messageText: match.messageText, colleagueName: match.colleagueName }]
      : [],
  );
}

function HideConversation({
  sessionId,
  membershipId,
  conversationId,
  onHidden,
}: {
  sessionId: string;
  membershipId: string;
  conversationId: string;
  onHidden: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className="mt-2 flex flex-col gap-2">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The conversation could not be hidden.</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        disabled={saving}
        onClick={() => {
          if (saving) return;
          setSaving(true);
          setError(false);
          void hideHistory({ sessionId, membershipId, conversationId }).then((hidden) => {
            setSaving(false);
            if (!hidden) {
              setError(true);
              return;
            }
            onHidden();
            window.dispatchEvent(new Event("message-sent"));
          });
        }}
      >
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Hiding…" : "Hide conversation"}</span>
      </Button>
    </div>
  );
}

async function hideHistory(input: { sessionId: string; membershipId: string; conversationId: string }): Promise<boolean> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/hide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "hidden";
}

function EditMessage({
  sessionId,
  membershipId,
  messageId,
  messageText,
}: {
  sessionId: string;
  membershipId: string;
  messageId: string;
  messageText: string;
}) {
  const [draft, setDraft] = useState(messageText);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"text" | "closed" | "failed" | null>(null);
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || draft.trim() === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void saveEdit({ sessionId, membershipId, messageId, messageText: draft }).then((result) => {
          setSaving(false);
          if (result !== "edited") {
            setError(result);
            return;
          }
          setNotice("The message is updated.");
          window.dispatchEvent(new Event("message-sent"));
        });
      }}
    >
      <Input aria-label="Edit message" value={draft} disabled={saving} onChange={(event) => setDraft(event.target.value)} />
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error === "closed" ? "That message can no longer be edited." : error === "text" ? "Write the message." : "The message could not be updated."}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || draft.trim() === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save edit"}</span>
      </Button>
    </form>
  );
}

function DeleteMessage({ sessionId, membershipId, messageId }: { sessionId: string; membershipId: string; messageId: string }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"closed" | "failed" | null>(null);
  return (
    <div className="mt-2 flex flex-col gap-2">
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error === "closed" ? "That message can no longer be deleted." : "The message could not be deleted."}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        disabled={saving}
        onClick={() => {
          if (saving) return;
          setSaving(true);
          setError(null);
          void removeMessage({ sessionId, membershipId, messageId }).then((result) => {
            setSaving(false);
            if (result !== "deleted") {
              setError(result);
              return;
            }
            window.dispatchEvent(new Event("message-sent"));
          });
        }}
      >
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Deleting…" : "Delete message"}</span>
      </Button>
    </div>
  );
}

async function removeMessage(input: {
  sessionId: string;
  membershipId: string;
  messageId: string;
}): Promise<"deleted" | "closed" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/messages/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "deleted") return "deleted";
  if (payload.error === "closed") return "closed";
  return "failed";
}

async function saveEdit(input: {
  sessionId: string;
  membershipId: string;
  messageId: string;
  messageText: string;
}): Promise<"edited" | "text" | "closed" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/messages/edit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "edited") return "edited";
  if (payload.error === "text" || payload.error === "closed") return payload.error;
  return "failed";
}

async function markRead(sessionId: string, membershipId: string, conversationId: string): Promise<boolean> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId, conversationId }),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "opened";
}

async function loadHistory(sessionId: string, membershipId: string): Promise<VisibleConversation[]> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/history`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { conversations?: VisibleConversation[] };
  return Array.isArray(payload.conversations) ? payload.conversations : [];
}
