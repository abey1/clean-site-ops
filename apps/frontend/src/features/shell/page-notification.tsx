import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import {
  AnnouncementBanner,
  type AnnouncementAction,
  type AnnouncementVariant,
} from "@/components/ui/announcement-banner";

export type PageNotificationInput = {
  variant: AnnouncementVariant;
  title: string;
  description: string;
  action?: AnnouncementAction;
  dismissible?: boolean;
  autoDismissMs?: number | null;
};

type PageNotificationState = PageNotificationInput & { id: number };

type PageNotificationContextValue = {
  notification: PageNotificationState | null;
  notify: (input: PageNotificationInput) => void;
  dismiss: () => void;
  clear: () => void;
};

const PageNotificationContext = createContext<PageNotificationContextValue | null>(null);

export function PageNotificationProvider({
  children,
  resetKey,
}: {
  children: ReactNode;
  resetKey: string;
}) {
  const [notification, setNotification] = useState<PageNotificationState | null>(null);
  const [seenKey, setSeenKey] = useState(resetKey);

  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setNotification(null);
  }

  const dismiss = useCallback(() => setNotification(null), []);
  const clear = useCallback(() => setNotification(null), []);
  const notify = useCallback((input: PageNotificationInput) => {
    setNotification((current) => {
      const autoDismissMs =
        input.autoDismissMs === undefined
          ? input.variant === "success"
            ? 5000
            : null
          : input.autoDismissMs;
      return {
        ...input,
        dismissible: input.dismissible ?? true,
        autoDismissMs,
        id: (current?.id ?? 0) + 1,
      };
    });
  }, []);

  const value = useMemo(
    () => ({ notification, notify, dismiss, clear }),
    [notification, notify, dismiss, clear],
  );

  return <PageNotificationContext.Provider value={value}>{children}</PageNotificationContext.Provider>;
}

export function usePageNotification() {
  const context = useContext(PageNotificationContext);
  if (context === null) {
    return {
      notification: null,
      notify: () => undefined,
      dismiss: () => undefined,
      clear: () => undefined,
    };
  }
  return context;
}

export function PageNotificationHost() {
  const { notification, dismiss } = usePageNotification();
  if (notification === null) return null;
  return (
    <AnnouncementBanner
      key={notification.id}
      appearance="page"
      variant={notification.variant}
      title={notification.title}
      description={notification.description}
      {...(notification.action === undefined ? {} : { action: notification.action })}
      dismissible={notification.dismissible !== false}
      {...(notification.autoDismissMs == null ? {} : { autoDismissMs: notification.autoDismissMs })}
      onDismiss={dismiss}
    />
  );
}
