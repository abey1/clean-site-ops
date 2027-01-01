import { useState } from "react";
import { AlertCircle, Loader2, OctagonMinus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type EndError = "assignment" | "ended" | "session" | "closed" | "unavailable";

const END_ERRORS: Record<EndError, string> = {
  assignment: "That assignment cannot be ended.",
  ended: "This assignment has already ended.",
  session: "This session cannot end an assignment. Sign in again.",
  closed: "This business cannot end an assignment right now.",
  unavailable: "The assignment could not be ended. Try again.",
};

export function EndAssignment({
  sessionId,
  membershipId,
  assignmentId,
  cleanerName,
  onEnded,
}: {
  sessionId: string;
  membershipId: string;
  assignmentId: string;
  cleanerName: string;
  onEnded: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<EndError | null>(null);
  const errorMessage = error === null ? null : END_ERRORS[error];
  const { notify } = usePageNotification();

  async function end() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestEnd(sessionId, membershipId, assignmentId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    notify({
      variant: "success",
      title: "Assignment deleted successfully",
      description: `${cleanerName} is no longer assigned to this shift.`,
    });
    onEnded();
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
        onClick={() => void end()}
      >
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <OctagonMinus aria-hidden="true" />}
        <span>{submitting ? "Ending assignment…" : `End assignment for ${cleanerName}`}</span>
      </Button>
    </div>
  );
}

async function requestEnd(
  sessionId: string,
  membershipId: string,
  assignmentId: string,
): Promise<{ outcome: "ended" } | { error: EndError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assignments/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, assignmentId }),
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
  if (payload.outcome === "ended") return { outcome: "ended" };
  if (payload.error === "assignment" || payload.error === "ended" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
