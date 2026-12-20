import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, UserRound } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";

type AssignError = "schedule" | "cancelled" | "cleaner" | "assigned" | "details" | "session" | "closed" | "unavailable";

const ASSIGN_ERRORS: Record<AssignError, string> = {
  schedule: "That shift cannot take a cleaner.",
  cancelled: "This shift is cancelled.",
  cleaner: "Choose an active cleaner in this business.",
  assigned: "That cleaner is already assigned to this shift.",
  details: "Choose a start date. The end date must be on or after the start date.",
  session: "This session cannot assign a cleaner. Sign in again.",
  closed: "This business cannot assign a cleaner right now.",
  unavailable: "The cleaner could not be assigned. Try again.",
};

const fieldClassName =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-input-background px-3.5 text-base text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70";

export type CleanerChoice = {
  userId: string;
  name: string;
  email?: string;
};

export function AssignCleaner({
  sessionId,
  membershipId,
  scheduleId,
  shiftName,
  cleaners,
  lockedCleanerUserId,
  onAssigned,
}: {
  sessionId: string;
  membershipId: string;
  scheduleId: string;
  shiftName: string;
  cleaners: CleanerChoice[];
  lockedCleanerUserId?: string;
  onAssigned: (assignment: { id: string; cleanerName: string; startDate: string }) => void;
}) {
  const [choice, setChoice] = useState(lockedCleanerUserId ?? "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AssignError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : ASSIGN_ERRORS[error];

  async function save(event: FormEvent) {
    event.preventDefault();
    if (submitting || choice === "" || startDate === "") return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestAssign(sessionId, membershipId, scheduleId, choice, startDate, endDate);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setNote(`${result.assignment.cleanerName} is assigned from ${result.assignment.startDate}.`);
    setChoice(lockedCleanerUserId ?? "");
    setStartDate("");
    setEndDate("");
    onAssigned({
      id: result.assignment.id,
      cleanerName: result.assignment.cleanerName,
      startDate: result.assignment.startDate,
    });
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => void save(event)}>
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
      {lockedCleanerUserId === undefined ? (
        <select
          aria-label={`Cleaner for ${shiftName}`}
          className={fieldClassName}
          value={choice}
          disabled={submitting}
          onChange={(event) => {
            setChoice(event.target.value);
            setNote(null);
            setError(null);
          }}
        >
          <option value="">Choose a cleaner</option>
          {cleaners.map((cleaner) => (
            <option key={cleaner.userId} value={cleaner.userId}>
              {cleaner.name}
            </option>
          ))}
        </select>
      ) : (
        <p className="text-sm text-[#0F172A]">
          {cleaners.find((cleaner) => cleaner.userId === lockedCleanerUserId)?.name ?? "Selected cleaner"}
        </p>
      )}
      <Input
        aria-label={`Assignment start for ${shiftName}`}
        type="date"
        value={startDate}
        required
        disabled={submitting}
        onChange={(event) => setStartDate(event.target.value)}
      />
      <Input
        aria-label={`Assignment end for ${shiftName}`}
        type="date"
        value={endDate}
        disabled={submitting}
        onChange={(event) => setEndDate(event.target.value)}
      />
      <Button
        type="submit"
        variant="outline"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={submitting || choice === "" || startDate === ""}
      >
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <UserRound aria-hidden="true" />}
        <span>{submitting ? "Assigning cleaner…" : "Assign cleaner"}</span>
      </Button>
    </form>
  );
}

async function requestAssign(
  sessionId: string,
  membershipId: string,
  scheduleId: string,
  cleanerUserId: string,
  startDate: string,
  endDate: string,
): Promise<
  | { assignment: { id: string; cleanerName: string; startDate: string } }
  | { error: AssignError }
> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        membershipId,
        scheduleId,
        cleanerUserId,
        startDate,
        endDate: endDate === "" ? null : endDate,
      }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; assignment?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; assignment?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "assigned" && payload.assignment !== null && typeof payload.assignment === "object") {
    const assignment = payload.assignment as Record<string, unknown>;
    if (
      typeof assignment["id"] === "string" &&
      typeof assignment["cleanerName"] === "string" &&
      typeof assignment["startDate"] === "string"
    ) {
      return {
        assignment: {
          id: assignment["id"],
          cleanerName: assignment["cleanerName"],
          startDate: assignment["startDate"],
        },
      };
    }
  }
  if (
    payload.error === "schedule" ||
    payload.error === "cancelled" ||
    payload.error === "cleaner" ||
    payload.error === "assigned" ||
    payload.error === "details" ||
    payload.error === "session"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
