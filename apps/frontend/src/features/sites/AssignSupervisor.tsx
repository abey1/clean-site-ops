import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, UserRound } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";

type AssignError = "site" | "supervisor" | "session" | "closed" | "unavailable";

const ASSIGN_ERRORS: Record<AssignError, string> = {
  site: "That site cannot be updated.",
  supervisor: "Choose an active supervisor in this business.",
  session: "This session cannot set a supervisor. Sign in again.",
  closed: "This business cannot set a supervisor right now.",
  unavailable: "The supervisor could not be saved. Try again.",
};

const fieldClassName =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-input-background px-3.5 text-base text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70";

export type SupervisorChoice = {
  userId: string;
  name: string;
};

export function AssignSupervisor({
  sessionId,
  membershipId,
  siteId,
  siteName,
  supervisorName,
  supervisors,
  onAssigned,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  supervisorName: string | null;
  supervisors: SupervisorChoice[];
  onAssigned: (supervisorName: string) => void;
}) {
  const initial = matchingChoice(supervisors, supervisorName);
  const [choice, setChoice] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AssignError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : ASSIGN_ERRORS[error];
  const selected = supervisors.find((supervisor) => supervisor.userId === choice);
  const unchanged = selected !== undefined && selected.name === supervisorName && initial === choice;

  async function save() {
    if (submitting || choice === "" || unchanged) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestAssign(sessionId, membershipId, siteId, choice);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setNote("The supervisor was saved.");
    onAssigned(result.supervisorName);
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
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
      <select
        aria-label={`Supervisor for ${siteName}`}
        className={fieldClassName}
        value={choice}
        disabled={submitting}
        onChange={(event) => {
          setChoice(event.target.value);
          setNote(null);
          setError(null);
        }}
      >
        <option value="">Choose a supervisor</option>
        {supervisors.map((supervisor) => (
          <option key={supervisor.userId} value={supervisor.userId}>
            {supervisor.name}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant="outline"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={submitting || choice === "" || unchanged}
        onClick={() => void save()}
      >
        {submitting ? (
          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <UserRound aria-hidden="true" />
        )}
        <span>{submitting ? "Saving supervisor…" : "Save supervisor"}</span>
      </Button>
    </div>
  );
}

function matchingChoice(supervisors: SupervisorChoice[], supervisorName: string | null): string {
  if (supervisorName === null || supervisorName === "") return "";
  const matches = supervisors.filter((supervisor) => supervisor.name === supervisorName);
  const only = matches.length === 1 ? matches[0] : undefined;
  return only === undefined ? "" : only.userId;
}

async function requestAssign(
  sessionId: string,
  membershipId: string,
  siteId: string,
  supervisorUserId: string,
): Promise<{ supervisorName: string } | { error: AssignError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/supervisor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId, supervisorUserId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; supervisorName?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; supervisorName?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "assigned" && typeof payload.supervisorName === "string") {
    return { supervisorName: payload.supervisorName };
  }
  if (payload.error === "site" || payload.error === "supervisor" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
