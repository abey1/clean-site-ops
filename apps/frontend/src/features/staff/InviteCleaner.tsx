import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, UserPlus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type InviteError = "email" | "invitation" | "session" | "closed" | "unavailable";
type ActionError = "waiting" | "session" | "closed" | "unavailable";

type PendingInvitation = {
  id: string;
  email: string;
};

const INVITE_ERRORS: Record<InviteError, string> = {
  email: "Enter an email address.",
  invitation: "A cleaner invitation is already waiting for that email.",
  session: "This session cannot send an invitation. Sign in again.",
  closed: "This business cannot invite a cleaner right now.",
  unavailable: "The invitation could not be sent. Try again.",
};

const ACTION_ERRORS: Record<ActionError, string> = {
  waiting: "This invitation is no longer waiting.",
  session: "This session cannot send an invitation. Sign in again.",
  closed: "This business cannot invite a cleaner right now.",
  unavailable: "The invitation could not be changed. Try again.",
};

export function InviteCleaner({
  sessionId,
  membershipId,
  disabled = false,
  refreshKey = 0,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  refreshKey?: number;
}) {
  const id = useId();
  const emailId = `${id}-email`;
  const errorId = `${id}-error`;
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<InviteError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<PendingInvitation[]>([]);
  const [listError, setListError] = useState<InviteError | null>(null);
  const [action, setAction] = useState<{ id: string; kind: "resend" | "revoke" } | null>(null);
  const [actionError, setActionError] = useState<ActionError | null>(null);

  async function refreshWaiting() {
    const result = await requestPendingInvitations(sessionId, membershipId);
    if ("error" in result) {
      setListError(result.error);
      return;
    }
    setListError(null);
    setWaiting(result.invitations);
  }

  useEffect(() => {
    let cancelled = false;
    void requestPendingInvitations(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setListError(result.error);
        return;
      }
      setListError(null);
      setWaiting(result.invitations);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || disabled || action !== null) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    setActionError(null);
    const result = await requestCleanerInvitation(sessionId, membershipId, email);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setEmail("");
    setNote(
      result.mail === "unsent"
        ? "The invitation was saved. The message could not be sent."
        : "The cleaner invitation was sent.",
    );
    await refreshWaiting();
  }

  async function resend(invitationId: string) {
    if (submitting || disabled || action !== null) return;
    setAction({ id: invitationId, kind: "resend" });
    setActionError(null);
    setNote(null);
    const result = await requestInvitationAction("/invitation/cleaner/resend", sessionId, membershipId, invitationId);
    setAction(null);
    if ("error" in result) {
      setActionError(result.error);
      await refreshWaiting();
      return;
    }
    setNote(
      result.mail === "unsent"
        ? "The invitation was saved. The message could not be sent."
        : "The cleaner invitation was sent again.",
    );
    await refreshWaiting();
  }

  async function revoke(invitationId: string) {
    if (submitting || disabled || action !== null) return;
    setAction({ id: invitationId, kind: "revoke" });
    setActionError(null);
    setNote(null);
    const result = await requestInvitationAction("/invitation/cleaner/revoke", sessionId, membershipId, invitationId);
    setAction(null);
    if ("error" in result) {
      setActionError(result.error);
      await refreshWaiting();
      return;
    }
    setWaiting((current) => current.filter((item) => item.id !== invitationId));
    setNote("The invitation was revoked.");
    await refreshWaiting();
  }

  const errorMessage = error === null ? null : INVITE_ERRORS[error];
  const listMessage = listError === null ? null : INVITE_ERRORS[listError];
  const actionMessage = actionError === null ? null : ACTION_ERRORS[actionError];
  const busy = submitting || action !== null;

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" aria-busy={busy}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={emailId}>Invite a cleaner</Label>
        <Input
          id={emailId}
          name="email"
          type="email"
          autoComplete="off"
          value={email}
          disabled={disabled || busy}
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
        disabled={disabled || busy}
      >
        {submitting ? (
          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <UserPlus aria-hidden="true" />
        )}
        <span>{submitting ? "Sending…" : "Send invitation"}</span>
      </Button>
      {waiting.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-foreground">Waiting invitations</p>
          <ul className="flex flex-col gap-2">
            {waiting.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-3 @sm:flex-row @sm:items-center @sm:justify-between"
              >
                <span className="min-w-0 text-sm font-medium break-words text-foreground">{item.email}</span>
                <span className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled || busy}
                    aria-label={`Resend invitation for ${item.email}`}
                    onClick={() => void resend(item.id)}
                  >
                    {action?.id === item.id && action.kind === "resend" ? "Working…" : "Resend"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled || busy}
                    aria-label={`Revoke invitation for ${item.email}`}
                    onClick={() => void revoke(item.id)}
                  >
                    {action?.id === item.id && action.kind === "revoke" ? "Working…" : "Revoke"}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {actionMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{actionMessage}</AlertDescription>
        </Alert>
      ) : null}
      {listMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{listMessage}</AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}

async function requestCleanerInvitation(
  sessionId: string,
  membershipId: string,
  email: string,
): Promise<{ outcome: "invited"; mail?: "unsent" } | { error: InviteError }> {
  const result = await postInvitation("/invitation/cleaner", { sessionId, membershipId, email });
  if ("error" in result) {
    return { error: result.error === "unavailable" ? "unavailable" : inviteError(result) };
  }
  if (result.outcome === "invited") {
    return result.mail === "unsent" ? { outcome: "invited", mail: "unsent" } : { outcome: "invited" };
  }
  return { error: "unavailable" };
}

async function requestPendingInvitations(
  sessionId: string,
  membershipId: string,
): Promise<{ invitations: PendingInvitation[] } | { error: InviteError }> {
  const result = await postInvitation("/invitation/cleaner/pending", { sessionId, membershipId });
  if ("error" in result) {
    return { error: result.error === "unavailable" ? "unavailable" : inviteError(result) };
  }
  if (result.outcome !== "listed" || !Array.isArray(result.invitations)) {
    return { error: "unavailable" };
  }
  const invitations: PendingInvitation[] = [];
  for (const item of result.invitations) {
    if (item === null || typeof item !== "object") continue;
    const row = item as { id?: unknown; email?: unknown };
    if (typeof row.id !== "string" || typeof row.email !== "string") continue;
    invitations.push({ id: row.id, email: row.email });
  }
  return { invitations };
}

async function requestInvitationAction(
  path: "/invitation/cleaner/resend" | "/invitation/cleaner/revoke",
  sessionId: string,
  membershipId: string,
  invitationId: string,
): Promise<{ outcome: "resent" | "revoked"; mail?: "unsent" } | { error: ActionError }> {
  const result = await postInvitation(path, { sessionId, membershipId, invitationId });
  if ("error" in result) {
    if (result.error === "invitation") return { error: "waiting" };
    if (result.error === "session") return { error: "session" };
    if (result.error === "business" || result.error === "subscription" || result.error === "forbidden") {
      return { error: "closed" };
    }
    return { error: "unavailable" };
  }
  if (result.outcome === "resent" || result.outcome === "revoked") {
    return result.mail === "unsent" ? { outcome: result.outcome, mail: "unsent" } : { outcome: result.outcome };
  }
  return { error: "unavailable" };
}

async function postInvitation(
  path: string,
  body: Record<string, string>,
): Promise<
  | { outcome: string; mail?: "unsent"; invitations?: unknown }
  | { error: string }
> {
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
  let payload: { outcome?: unknown; mail?: unknown; error?: unknown; invitations?: unknown };
  try {
    payload = (await response.json()) as {
      outcome?: unknown;
      mail?: unknown;
      error?: unknown;
      invitations?: unknown;
    };
  } catch {
    return { error: "unavailable" };
  }
  if (typeof payload.outcome === "string") {
    return {
      outcome: payload.outcome,
      ...(payload.mail === "unsent" ? { mail: "unsent" as const } : {}),
      ...(payload.invitations !== undefined ? { invitations: payload.invitations } : {}),
    };
  }
  if (typeof payload.error === "string") {
    return { error: payload.error };
  }
  return { error: "unavailable" };
}

function inviteError(result: { error: string }): InviteError {
  if (result.error === "email" || result.error === "invitation" || result.error === "session") {
    return result.error;
  }
  if (result.error === "business" || result.error === "subscription" || result.error === "forbidden") {
    return "closed";
  }
  return "unavailable";
}
