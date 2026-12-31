import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, LogIn } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CHECK_IN_ERRORS, requestCheckIn, type CheckInChoice, type CheckInError } from "../attendance/attendance-api";
import { forgetPendingSiteQr, readPendingSiteQr } from "../attendance/pending-qr";

export function CheckIn({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<Exclude<CheckInError, "choice"> | null>(null);
  const [choices, setChoices] = useState<CheckInChoice[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : CHECK_IN_ERRORS[error];

  useEffect(() => {
    const pending = readPendingSiteQr();
    if (pending === null) return;
    setToken(pending);
  }, []);

  async function checkIn(assignmentId?: string) {
    if (submitting || token.trim() === "") return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestCheckIn(sessionId, membershipId, token.trim(), assignmentId);
    setSubmitting(false);
    if ("error" in result) {
      if (result.error === "choice" && result.assignments !== undefined) {
        setChoices(result.assignments);
        return;
      }
      setChoices(null);
      setError(result.error === "choice" ? "unavailable" : result.error);
      return;
    }
    setChoices(null);
    setToken("");
    forgetPendingSiteQr();
    setNote(
      `You are checked in at ${result.attendance.siteName} for ${result.attendance.shiftName}. The expected duration is ${result.attendance.expectedDurationMinutes} minutes.`,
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
      {choices !== null ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Choose the shift to start</p>
          {choices.map((choice) => (
            <Button key={choice.id} type="button" variant="outline" disabled={submitting} onClick={() => void checkIn(choice.id)}>
              {choice.shiftName}
            </Button>
          ))}
        </div>
      ) : null}
      <Button type="submit" className="w-full @sm:w-auto @sm:self-start" disabled={submitting || token.trim() === ""}>
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <LogIn aria-hidden="true" />}
        <span>{submitting ? "Checking in…" : "Check in"}</span>
      </Button>
    </form>
  );
}
