import { useEffect, useState } from "react";
import { AlertCircle, ScrollText } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";

type AuditRow = { id: string; occurredAt: string; action: string; entityType: string; actorName: string | null };
type AuditError = "session" | "closed" | "unavailable";

const AUDIT_ERRORS: Record<AuditError, string> = {
  session: "This session cannot show the audit history. Sign in again.",
  closed: "This business cannot show the audit history right now.",
  unavailable: "The audit history could not be loaded. Try again.",
};

export function AuditHistory({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [events, setEvents] = useState<AuditRow[] | null>(null);
  const [error, setError] = useState<AuditError | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestHistory(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setEvents(null);
        return;
      }
      setError(null);
      setEvents(result.events);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  const errorMessage = error === null ? null : AUDIT_ERRORS[error];

  return (
    <section className="flex flex-col gap-2" aria-busy={events === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ScrollText aria-hidden="true" className="size-4 shrink-0" />
        <span>Audit history</span>
      </p>
      {events === null && error === null ? <p role="status" className="text-sm text-muted-foreground">Loading the audit history…</p> : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {events !== null && events.length === 0 ? <p role="status" className="text-sm text-muted-foreground">No audit history.</p> : null}
      {events !== null && events.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {events.map((event) => (
            <li key={event.id} role="status" className="text-sm text-muted-foreground">{describe(event)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function describe(event: AuditRow): string {
  const when = new Date(event.occurredAt).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
  const who = event.actorName === null ? "The business" : event.actorName;
  return `${when}. ${who}. ${label(event.action)}.`;
}

function label(action: string): string {
  const words = action.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function requestHistory(sessionId: string, membershipId: string): Promise<{ events: AuditRow[] } | { error: AuditError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/audit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; events?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.events)) {
    const events = payload.events.filter(isAuditRow);
    if (events.length === payload.events.length) return { events };
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") return { error: "closed" };
  return { error: "unavailable" };
}

function isAuditRow(value: unknown): value is AuditRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.occurredAt === "string" && typeof row.action === "string" && typeof row.entityType === "string" && (row.actorName === null || typeof row.actorName === "string");
}
