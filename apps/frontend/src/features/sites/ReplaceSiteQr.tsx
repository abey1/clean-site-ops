import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Replace, X } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";
import { SiteCodeLabel } from "./SiteCodeLabel";

type ReplaceError = "site" | "label" | "pending" | "replacement" | "confirmed" | "cancelled" | "session" | "forbidden" | "closed" | "unavailable";

const REPLACE_ERRORS: Record<ReplaceError, string> = {
  site: "That site cannot replace its code.",
  label: "This site has no active code to replace.",
  pending: "This site already has a replacement waiting.",
  replacement: "That replacement cannot be changed.",
  confirmed: "This replacement is already confirmed.",
  cancelled: "This replacement is already cancelled.",
  session: "This session cannot replace a site code. Sign in again.",
  forbidden: "You do not have permission to replace site QR codes.",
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
  siteActive,
  canReplace,
  onStarted,
  onFinished,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  registered: boolean;
  pending: PendingReplacement | null;
  siteActive: boolean;
  canReplace: boolean;
  onStarted: (replacement: PendingReplacement) => void;
  onFinished: (promotedToken?: string | null) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ReplaceError | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const { notify } = usePageNotification();
  const errorMessage = error === null ? null : REPLACE_ERRORS[error];
  const shownToken = token ?? pending?.token ?? null;
  const waiting = pending !== null;

  async function start() {
    if (submitting || !registered || pending !== null) return;
    setSubmitting(true);
    setError(null);
    const result = await requestStart(sessionId, membershipId, siteId);
    setSubmitting(false);
    if ("error" in result) {
      reportReplaceError(result.error, setError, notify);
      return;
    }
    setToken(result.token);
    notify({
      variant: "success",
      title: "QR code generated successfully",
      description: `A replacement code for ${siteName} is waiting for confirmation.`,
    });
    onStarted({ id: result.replacementId, labelNumber: result.labelNumber, token: result.token });
  }

  async function confirm() {
    if (submitting || pending === null) return;
    setSubmitting(true);
    setError(null);
    const result = await requestFinish(sessionId, membershipId, pending.id, "confirm");
    setSubmitting(false);
    if ("error" in result) {
      reportReplaceError(result.error, setError, notify);
      return;
    }
    setToken(null);
    notify({
      variant: "success",
      title: "QR code replaced successfully",
      description: `The replacement code is now the active code for ${siteName}.`,
    });
    onFinished(shownToken);
  }

  async function cancel() {
    if (submitting || pending === null) return;
    setSubmitting(true);
    setError(null);
    const result = await requestFinish(sessionId, membershipId, pending.id, "cancel");
    setSubmitting(false);
    if ("error" in result) {
      reportReplaceError(result.error, setError, notify);
      return;
    }
    setToken(null);
    notify({
      variant: "success",
      title: "QR replacement cancelled",
      description: `The current code for ${siteName} stays active.`,
    });
    onFinished();
  }

  if (!registered && pending === null) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {waiting && shownToken !== null ? (
        <SiteCodeLabel
          siteName={siteName}
          token={shownToken}
          kind="replacement"
          labelStatus="PENDING"
          siteActive={siteActive}
        />
      ) : null}
      {waiting && shownToken === null ? (
        <p role="status" className="text-sm text-[#64748B]">
          A replacement code for {siteName} is waiting for confirmation. That code was saved before codes stayed visible.
        </p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {registered && pending === null && canReplace ? (
        <button
          type="button"
          className="mt-1 inline-flex h-14 w-full items-center justify-center gap-2 rounded-[12px] border border-[#CBD5E1] bg-white px-4 text-[15px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-[#94A3B8] sm:text-base"
          disabled={submitting}
          onClick={() => void start()}
        >
          {submitting ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : <Replace aria-hidden="true" className="size-5" />}
          <span>{submitting ? "Starting replacement…" : `Replace the site code for ${siteName}`}</span>
        </button>
      ) : null}
      {waiting && canReplace ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            className="h-12 w-full rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552] sm:w-auto"
            disabled={submitting}
            onClick={() => void confirm()}
          >
            {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <CheckCircle2 aria-hidden="true" />}
            <span>{`Confirm the replacement code for ${siteName}`}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full rounded-[10px] border-[#CBD5E1] bg-white px-5 text-[15px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] sm:w-auto"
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

function reportReplaceError(
  error: ReplaceError,
  setError: (error: ReplaceError) => void,
  notify: (input: { variant: "error"; title: string; description: string }) => void,
) {
  setError(error);
  if (error === "forbidden") {
    notify({
      variant: "error",
      title: "Unable to replace site QR code",
      description: REPLACE_ERRORS.forbidden,
    });
  }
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
    payload.error === "session" ||
    payload.error === "forbidden"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
