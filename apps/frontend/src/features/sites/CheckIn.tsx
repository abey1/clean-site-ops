import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, LogIn } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type CheckInError = "label" | "assignment" | "open" | "session" | "closed" | "unavailable";

const CHECK_IN_ERRORS: Record<CheckInError, string> = {
  label: "That site code cannot be used to check in.",
  assignment: "You do not have a shift at that site.",
  open: "You are already checked in.",
  session: "This session cannot check in. Sign in again.",
  closed: "This business cannot check you in right now.",
  unavailable: "Check-in could not be saved. Try again.",
};

export function CheckIn({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CheckInError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : CHECK_IN_ERRORS[error];

  async function checkIn() {
    if (submitting || token.trim() === "") return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestCheckIn(sessionId, membershipId, token.trim());
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setToken("");
    setNote(
      `You are checked in at ${result.siteName} for ${result.shiftName}. The expected duration is ${result.expectedDurationMinutes} minutes.`,
    );
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void checkIn();
      }}
    >
      <Label htmlFor="site-code">Site code</Label>
      <Input
        id="site-code"
        name="siteCode"
        autoComplete="off"
        spellCheck={false}
        value={token}
        disabled={submitting}
        onChange={(event) => setToken(event.target.value)}
      />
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
      <Button type="submit" className="w-full @sm:w-auto @sm:self-start" disabled={submitting || token.trim() === ""}>
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <LogIn aria-hidden="true" />}
        <span>{submitting ? "Checking in…" : "Check in"}</span>
      </Button>
    </form>
  );
}

async function requestCheckIn(
  sessionId: string,
  membershipId: string,
  token: string,
): Promise<{ siteName: string; shiftName: string; expectedDurationMinutes: number } | { error: CheckInError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, token }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: {
    outcome?: unknown;
    attendance?: { siteName?: unknown; shiftName?: unknown; expectedDurationMinutes?: unknown };
    error?: unknown;
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  const attendance = payload.attendance;
  if (
    payload.outcome === "checked-in" &&
    attendance !== undefined &&
    typeof attendance.siteName === "string" &&
    typeof attendance.shiftName === "string" &&
    typeof attendance.expectedDurationMinutes === "number"
  ) {
    return {
      siteName: attendance.siteName,
      shiftName: attendance.shiftName,
      expectedDurationMinutes: attendance.expectedDurationMinutes,
    };
  }
  if (payload.error === "label" || payload.error === "assignment" || payload.error === "open" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
