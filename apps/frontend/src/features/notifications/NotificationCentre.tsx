import { useEffect, useState } from "react";
import { AlertCircle, Bell, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
  const [notice, setNotice] = useState<string | null>(null);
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
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {notifications.some((notification) => !notification.read) ? (
        <MarkVisibleRead
          sessionId={sessionId}
          membershipId={membershipId}
          onRead={() => {
            setNotice("The notifications are read.");
            setNotifications((current) => current.map((row) => ({ ...row, read: true })));
          }}
        />
      ) : null}
      {notifications.length === 0 ? <p className="text-sm text-muted-foreground">No notifications.</p> : null}
      <ul className="flex flex-col gap-2">
        {notifications.map((notification) => (
          <li key={notification.notificationId} className="text-sm text-foreground">
            <p className="font-medium">{notification.title}</p>
            <p>{notification.message}</p>
            {notification.read ? null : (
              <MarkRead
                sessionId={sessionId}
                membershipId={membershipId}
                notificationId={notification.notificationId}
                onRead={() => {
                  setNotice("The notification is read.");
                  setNotifications((current) => current.map((row) => row.notificationId === notification.notificationId ? { ...row, read: true } : row));
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MarkRead({
  sessionId,
  membershipId,
  notificationId,
  onRead,
}: {
  sessionId: string;
  membershipId: string;
  notificationId: string;
  onRead: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className="mt-2 flex flex-col gap-2">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The notification could not be marked read.</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        disabled={saving}
        onClick={() => {
          if (saving) return;
          setSaving(true);
          setError(false);
          void markRead({ sessionId, membershipId, notificationId }).then((read) => {
            setSaving(false);
            if (!read) {
              setError(true);
              return;
            }
            onRead();
          });
        }}
      >
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Mark read"}</span>
      </Button>
    </div>
  );
}

function MarkVisibleRead({
  sessionId,
  membershipId,
  onRead,
}: {
  sessionId: string;
  membershipId: string;
  onRead: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The notifications could not be marked read.</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        disabled={saving}
        onClick={() => {
          if (saving) return;
          setSaving(true);
          setError(false);
          void markVisibleRead({ sessionId, membershipId }).then((read) => {
            setSaving(false);
            if (!read) {
              setError(true);
              return;
            }
            onRead();
          });
        }}
      >
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Mark all read"}</span>
      </Button>
    </div>
  );
}

async function markVisibleRead(input: { sessionId: string; membershipId: string }): Promise<boolean> {
  const response = await fetch(`${shell.apiBaseUrl}/notifications/read-visible`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "read";
}

async function markRead(input: { sessionId: string; membershipId: string; notificationId: string }): Promise<boolean> {
  const response = await fetch(`${shell.apiBaseUrl}/notifications/read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "read";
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
