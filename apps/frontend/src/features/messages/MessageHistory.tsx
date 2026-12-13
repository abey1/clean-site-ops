import { useEffect, useState } from "react";

import { shell } from "../../shell";

type VisibleMessage = { messageId: string; messageText: string; senderName: string; mine: boolean };
type VisibleConversation = { conversationId: string; colleagueName: string; messages: VisibleMessage[] };

export function MessageHistory({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [conversations, setConversations] = useState<VisibleConversation[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void loadHistory(sessionId, membershipId).then((rows) => {
        if (!cancelled) setConversations(rows);
      });
    };
    load();
    window.addEventListener("conversation-opened", load);
    window.addEventListener("message-sent", load);
    return () => {
      cancelled = true;
      window.removeEventListener("conversation-opened", load);
      window.removeEventListener("message-sent", load);
    };
  }, [sessionId, membershipId]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">Messages</h2>
      {conversations.length === 0 ? <p className="text-sm text-muted-foreground">No conversation is open.</p> : null}
      {conversations.map((conversation) => (
        <article key={conversation.conversationId} className="rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">{conversation.colleagueName}</p>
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

async function loadHistory(sessionId: string, membershipId: string): Promise<VisibleConversation[]> {
  const response = await fetch(`${shell.apiBaseUrl}/conversations/history`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { conversations?: VisibleConversation[] };
  return Array.isArray(payload.conversations) ? payload.conversations : [];
}
