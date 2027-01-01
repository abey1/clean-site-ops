import { useId, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, UserPlus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type InviteError = "email" | "invitation" | "session" | "closed" | "unavailable";

const INVITE_ERRORS: Record<InviteError, string> = {
  email: "Enter an email address.",
  invitation: "A supervisor invitation is already waiting for that email.",
  session: "This session cannot send an invitation. Sign in again.",
  closed: "This business cannot invite a supervisor right now.",
  unavailable: "The invitation could not be sent. Try again.",
};

export function InviteSupervisor({
  sessionId,
  membershipId,
  disabled = false,
  onInvited,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  onInvited?: () => void;
}) {
  const id = useId();
  const emailId = `${id}-email`;
  const errorId = `${id}-error`;
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<InviteError | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || disabled) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestSupervisorInvitation(sessionId, membershipId, email);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setEmail("");
    onInvited?.();
    setNote(
      result.mail === "unsent"
        ? "The invitation was saved. The message could not be sent."
        : "The supervisor invitation was sent.",
    );
  }

  const errorMessage = error === null ? null : INVITE_ERRORS[error];

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" aria-busy={submitting}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={emailId}>Invite a supervisor</Label>
        <Input
          id={emailId}
          name="email"
          type="email"
          autoComplete="off"
          value={email}
          disabled={disabled || submitting}
          aria-invalid={error === "email" || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
      </div>
      {note !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" id={errorId} role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="submit"
        variant="outline"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={disabled || submitting}
      >
        {submitting ? (
          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <UserPlus aria-hidden="true" />
        )}
        <span>{submitting ? "Sending…" : "Send invitation"}</span>
      </Button>
    </form>
  );
}

async function requestSupervisorInvitation(
  sessionId: string,
  membershipId: string,
  email: string,
): Promise<{ outcome: "invited"; mail?: "unsent" } | { error: InviteError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/invitation/supervisor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, email }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; mail?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; mail?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "invited") {
    return payload.mail === "unsent" ? { outcome: "invited", mail: "unsent" } : { outcome: "invited" };
  }
  if (typeof payload.error === "string") {
    if (payload.error === "email" || payload.error === "invitation" || payload.error === "session") {
      return { error: payload.error };
    }
    if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
      return { error: "closed" };
    }
  }
  return { error: "unavailable" };
}
