import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, LogOut } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";

type CheckOutError = "none" | "session" | "closed" | "unavailable";

const CHECK_OUT_ERRORS: Record<CheckOutError, string> = {
  none: "You are not checked in.",
  session: "This session cannot check out. Sign in again.",
  closed: "This business cannot check you out right now.",
  unavailable: "Check-out could not be saved. Try again.",
};

export function CheckOut({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CheckOutError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : CHECK_OUT_ERRORS[error];

  async function checkOut() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestCheckOut(sessionId, membershipId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setNote(
      `You are checked out of ${result.siteName}. The recorded duration is ${result.recordedDurationMinutes} minutes.`,
    );
  }

  return (
    <div className="flex flex-col gap-2">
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
      <Button type="button" className="w-full @sm:w-auto @sm:self-start" disabled={submitting} onClick={() => void checkOut()}>
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <LogOut aria-hidden="true" />}
        <span>{submitting ? "Checking out…" : "Check out"}</span>
      </Button>
    </div>
  );
}

async function requestCheckOut(
  sessionId: string,
  membershipId: string,
): Promise<{ siteName: string; recordedDurationMinutes: number } | { error: CheckOutError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/check-out`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: {
    outcome?: unknown;
    attendance?: { siteName?: unknown; recordedDurationMinutes?: unknown };
    error?: unknown;
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  const attendance = payload.attendance;
  if (
    payload.outcome === "checked-out" &&
    attendance !== undefined &&
    typeof attendance.siteName === "string" &&
    typeof attendance.recordedDurationMinutes === "number"
  ) {
    return {
      siteName: attendance.siteName,
      recordedDurationMinutes: attendance.recordedDurationMinutes,
    };
  }
  if (payload.error === "none" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
