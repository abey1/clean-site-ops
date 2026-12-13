import { useEffect, useState } from "react";
import { Bell } from "lucide-react";

import { shell } from "../../shell";

type ListedNotification = {
  notificationId: string;
  code: string;
  title: string;
  message: string;
  read: boolean;
};

export function NotificationCentre({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [centre, setCentre] = useState(false);
  const [notifications, setNotifications] = useState<ListedNotification[]>([]);
  useEffect(() => {
    let cancelled = false;
    void loadNotifications(sessionId, membershipId).then((result) => {
      if (cancelled || result === null) return;
      setCentre(result.centre);
      setNotifications(result.notifications);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);
  if (!centre) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Bell aria-hidden="true" className="size-4 shrink-0" />
        <span>Notifications</span>
      </h2>
      {notifications.length === 0 ? <p className="text-sm text-muted-foreground">No notifications.</p> : null}
      <ul className="flex flex-col gap-2">
        {notifications.map((notification) => (
          <li key={notification.notificationId} className="text-sm text-foreground">
            <p className="font-medium">{notification.title}</p>
            <p>{notification.message}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ContextualAlert({
  sessionId,
  membershipId,
  code,
}: {
  sessionId: string;
  membershipId: string;
  code: string;
}) {
  const [messages, setMessages] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    void loadNotifications(sessionId, membershipId).then((result) => {
      if (cancelled || result === null || result.centre) return;
      setMessages(result.notifications.filter((notification) => notification.code === code).map((notification) => notification.message));
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, code]);
  if (messages.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {messages.map((message) => (
        <p key={message} className="text-sm text-foreground" role="status">{message}</p>
      ))}
    </div>
  );
}

async function loadNotifications(sessionId: string, membershipId: string): Promise<{ centre: boolean; notifications: ListedNotification[] } | null> {
  const response = await fetch(`${shell.apiBaseUrl}/notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { outcome?: unknown; centre?: unknown; notifications?: ListedNotification[] };
  if (payload.outcome !== "listed" || typeof payload.centre !== "boolean" || !Array.isArray(payload.notifications)) return null;
  return { centre: payload.centre, notifications: payload.notifications };
}
