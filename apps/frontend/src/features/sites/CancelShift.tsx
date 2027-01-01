import { useState } from "react";
import { AlertCircle, Ban, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type CancelError = "schedule" | "cancelled" | "session" | "closed" | "unavailable";

const CANCEL_ERRORS: Record<CancelError, string> = {
  schedule: "That shift cannot be cancelled.",
  cancelled: "This shift is already cancelled.",
  session: "This session cannot cancel a shift. Sign in again.",
  closed: "This business cannot cancel a shift right now.",
  unavailable: "The shift could not be cancelled. Try again.",
};

export function CancelShift({
  sessionId,
  membershipId,
  scheduleId,
  shiftName,
  onCancelled,
  appearance = "button",
}: {
  sessionId: string;
  membershipId: string;
  scheduleId: string;
  shiftName: string;
  onCancelled: () => void;
  appearance?: "button" | "menu";
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CancelError | null>(null);
  const { notify } = usePageNotification();
  const errorMessage = error === null ? null : CANCEL_ERRORS[error];

  async function cancel() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestCancel(sessionId, membershipId, scheduleId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      notify({
        variant: "error",
        title: "Unable to cancel shift",
        description: CANCEL_ERRORS[result.error],
      });
      return;
    }
    notify({
      variant: "success",
      title: "Shift cancelled successfully",
      description: `${shiftName} has been cancelled.`,
    });
    onCancelled();
  }

  if (appearance === "menu") {
    return (
      <div className="flex flex-col gap-1">
        {errorMessage !== null ? (
          <p role="alert" className="px-3 py-1 text-sm text-[#DC2626]">{errorMessage}</p>
        ) : null}
        <button
          type="button"
          role="menuitem"
          className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-[#DC2626] hover:bg-[#FEF2F2] disabled:text-[#94A3B8]"
          disabled={submitting}
          onClick={() => void cancel()}
        >
          {submitting ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <Ban aria-hidden="true" className="size-4" />}
          {submitting ? "Cancelling…" : "Cancel shift"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={submitting}
        onClick={() => void cancel()}
      >
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Ban aria-hidden="true" />}
        <span>{submitting ? "Cancelling…" : `Cancel ${shiftName}`}</span>
      </Button>
    </div>
  );
}

async function requestCancel(
  sessionId: string,
  membershipId: string,
  scheduleId: string,
): Promise<{ outcome: "cancelled" } | { error: CancelError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, scheduleId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "cancelled") return { outcome: "cancelled" };
  if (payload.error === "schedule" || payload.error === "cancelled" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
