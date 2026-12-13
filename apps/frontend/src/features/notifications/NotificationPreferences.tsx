import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, SlidersHorizontal } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";

type ListedPreference = {
  code: string;
  name: string;
  classification: "OPTIONAL" | "REQUIRED";
  inAppEnabled: boolean;
  pushEnabled: boolean;
};

export function NotificationPreferences({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [push, setPush] = useState(false);
  const [preferences, setPreferences] = useState<ListedPreference[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadPreferences(sessionId, membershipId).then((result) => {
      if (cancelled || result === null) return;
      setPush(result.push);
      setPreferences(result.preferences);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);
  if (preferences === null) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
        <span>Notification preferences</span>
      </h2>
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      <ul className="flex flex-col gap-3">
        {preferences.map((preference) => (
          <PreferenceRow
            key={preference.code}
            sessionId={sessionId}
            membershipId={membershipId}
            preference={preference}
            pushAvailable={push}
            onSaved={(next) => {
              setNotice("The preference is saved.");
              setPreferences((current) => current?.map((row) => row.code === next.code ? next : row) ?? null);
            }}
          />
        ))}
      </ul>
    </section>
  );
}

function PreferenceRow({
  sessionId,
  membershipId,
  preference,
  pushAvailable,
  onSaved,
}: {
  sessionId: string;
  membershipId: string;
  preference: ListedPreference;
  pushAvailable: boolean;
  onSaved: (preference: ListedPreference) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function change(next: ListedPreference) {
    if (saving) return;
    setSaving(true);
    setError(null);
    const saved = await savePreference({
      sessionId,
      membershipId,
      code: next.code,
      inAppEnabled: next.inAppEnabled,
      pushEnabled: next.pushEnabled,
    });
    setSaving(false);
    if (!saved) {
      setError("The preference could not be saved.");
      return;
    }
    onSaved(next);
  }
  return (
    <li className="flex flex-col gap-2 text-sm text-foreground">
      <p className="font-medium">{preference.name}</p>
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          aria-label={`In app for ${preference.name}`}
          checked={preference.inAppEnabled}
          disabled={preference.classification === "REQUIRED" || saving}
          onChange={(event) => {
            void change({ ...preference, inAppEnabled: event.target.checked });
          }}
        />
        <span>In app</span>
        {saving ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : null}
      </label>
      {pushAvailable ? (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            aria-label={`Push for ${preference.name}`}
            checked={preference.pushEnabled}
            disabled={saving}
            onChange={(event) => {
              void change({ ...preference, pushEnabled: event.target.checked });
            }}
          />
          <span>Push</span>
        </label>
      ) : null}
    </li>
  );
}

async function loadPreferences(sessionId: string, membershipId: string): Promise<{ push: boolean; preferences: ListedPreference[] } | null> {
  const response = await fetch(`${shell.apiBaseUrl}/notification-preferences`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { outcome?: unknown; push?: unknown; preferences?: ListedPreference[] };
  if (payload.outcome !== "listed" || typeof payload.push !== "boolean" || !Array.isArray(payload.preferences)) return null;
  return { push: payload.push, preferences: payload.preferences };
}

async function savePreference(input: {
  sessionId: string;
  membershipId: string;
  code: string;
  inAppEnabled: boolean;
  pushEnabled: boolean;
}): Promise<boolean> {
  const response = await fetch(`${shell.apiBaseUrl}/notification-preferences/update`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "updated";
}
