import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Replace, X } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";
import { SiteCodeLabel } from "./SiteCodeLabel";

type ReplaceError = "site" | "label" | "pending" | "replacement" | "confirmed" | "cancelled" | "session" | "closed" | "unavailable";

const REPLACE_ERRORS: Record<ReplaceError, string> = {
  site: "That site cannot replace its code.",
  label: "This site has no active code to replace.",
  pending: "This site already has a replacement waiting.",
  replacement: "That replacement cannot be changed.",
  confirmed: "This replacement is already confirmed.",
  cancelled: "This replacement is already cancelled.",
  session: "This session cannot replace a site code. Sign in again.",
  closed: "This business cannot replace a site code right now.",
  unavailable: "The site code replacement could not be saved. Try again.",
};

type PendingReplacement = {
  id: string;
  labelNumber: number;
  token: string | null;
};

export function ReplaceSiteQr({
  sessionId,
  membershipId,
  siteId,
  siteName,
  registered,
  pending,
  onStarted,
  onFinished,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  registered: boolean;
  pending: PendingReplacement | null;
  onStarted: (replacement: PendingReplacement) => void;
  onFinished: (promotedToken?: string | null) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ReplaceError | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : REPLACE_ERRORS[error];
  const shownToken = token ?? pending?.token ?? null;
  const waiting = pending !== null && note === null;

  async function start() {
    if (submitting || !registered || pending !== null) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestStart(sessionId, membershipId, siteId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setToken(result.token);
    onStarted({ id: result.replacementId, labelNumber: result.labelNumber, token: result.token });
  }

  async function confirm() {
    if (submitting || pending === null) return;
    setSubmitting(true);
    setError(null);
    const result = await requestFinish(sessionId, membershipId, pending.id, "confirm");
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setToken(null);
    setNote(`The replacement code is now the active code for ${siteName}.`);
    onFinished(shownToken);
  }

  async function cancel() {
    if (submitting || pending === null) return;
    setSubmitting(true);
    setError(null);
    const result = await requestFinish(sessionId, membershipId, pending.id, "cancel");
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setToken(null);
    setNote(`The replacement was cancelled. The current code for ${siteName} stays active.`);
    onFinished();
  }

  if (!registered && pending === null && note === null) {
    return null;
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      {waiting && shownToken !== null ? <SiteCodeLabel siteName={siteName} token={shownToken} kind="replacement" /> : null}
      {waiting && shownToken === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          A replacement code for {siteName} is waiting for confirmation. That code was saved before codes stayed visible.
        </p>
      ) : null}
      {note !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {registered && pending === null ? (
        <Button
          type="button"
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          disabled={submitting}
          onClick={() => void start()}
        >
          {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Replace aria-hidden="true" />}
          <span>{submitting ? "Starting replacement…" : `Replace the site code for ${siteName}`}</span>
        </Button>
      ) : null}
      {waiting ? (
        <div className="flex flex-col gap-2 @sm:flex-row">
          <Button
            type="button"
            className="w-full @sm:w-auto"
            disabled={submitting}
            onClick={() => void confirm()}
          >
            {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <CheckCircle2 aria-hidden="true" />}
            <span>{`Confirm the replacement code for ${siteName}`}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full @sm:w-auto"
            disabled={submitting}
            onClick={() => void cancel()}
          >
            <X aria-hidden="true" />
            <span>{`Cancel the replacement code for ${siteName}`}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

async function requestStart(
  sessionId: string,
  membershipId: string,
  siteId: string,
): Promise<{ replacementId: string; labelNumber: number; token: string } | { error: ReplaceError }> {
  return requestJson("/sites/qr/replace", { sessionId, membershipId, siteId }, (payload) => {
    if (
      payload.outcome === "started" &&
      typeof payload.replacementId === "string" &&
      typeof payload.labelNumber === "number" &&
      typeof payload.token === "string" &&
      payload.token.length > 0
    ) {
      return { replacementId: payload.replacementId, labelNumber: payload.labelNumber, token: payload.token };
    }
    return null;
  });
}

async function requestFinish(
  sessionId: string,
  membershipId: string,
  replacementId: string,
  action: "confirm" | "cancel",
): Promise<{ ok: true } | { error: ReplaceError }> {
  const path = action === "confirm" ? "/sites/qr/replacements/confirm" : "/sites/qr/replacements/cancel";
  const expected = action === "confirm" ? "confirmed" : "cancelled";
  return requestJson(path, { sessionId, membershipId, replacementId }, (payload) =>
    payload.outcome === expected ? { ok: true as const } : null,
  );
}

async function requestJson<T>(
  path: string,
  body: Record<string, string>,
  read: (payload: { outcome?: unknown; replacementId?: unknown; labelNumber?: unknown; token?: unknown; error?: unknown }) => T | null,
): Promise<T | { error: ReplaceError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; replacementId?: unknown; labelNumber?: unknown; token?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  const value = read(payload);
  if (value !== null) return value;
  if (
    payload.error === "site" ||
    payload.error === "label" ||
    payload.error === "pending" ||
    payload.error === "replacement" ||
    payload.error === "confirmed" ||
    payload.error === "cancelled" ||
    payload.error === "session"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
