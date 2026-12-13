import { useEffect, useState } from "react";

import { shell } from "../../shell";

type VisibleMessage = { messageId: string; messageText: string; senderName: string; mine: boolean };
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
      {conversations.length === 0 ? <p className="text-sm text-muted-foreground">No conversation is open.</p> : null}
      {conversations.map((conversation) => (
        <article key={conversation.conversationId} className="rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">{conversation.colleagueName}</p>
          {conversation.hasUnseenMessage && !opened.includes(conversation.conversationId) ? <p className="text-sm text-muted-foreground">Unseen</p> : null}
          {opened.includes(conversation.conversationId) ? <p className="text-sm text-muted-foreground">This conversation is open.</p> : null}
          {conversation.messages.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}
          <ul className="mt-2 flex flex-col gap-1">
            {conversation.messages.map((message) => (
              <li key={message.messageId} className="text-sm text-foreground">{message.senderName}: {message.messageText}</li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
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
