import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle, Ban, CheckCircle2, Clock, Loader2, Mail, RefreshCw, UserPlus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type InviteError = "email" | "invitation" | "session" | "closed" | "unavailable";
type ActionError = "waiting" | "session" | "closed" | "unavailable";

type PendingInvitation = {
  id: string;
  email: string;
  expiresAt: string | null;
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
  appearance = "form",
  emailFieldId,
  onClose,
  onInvited,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  refreshKey?: number;
  appearance?: "form" | "site" | "page";
  emailFieldId?: string;
  onClose?: () => void;
  onInvited?: () => void;
}) {
  const id = useId();
  const emailId = emailFieldId ?? `${id}-email`;
  const errorId = `${id}-error`;
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<InviteError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<PendingInvitation[]>([]);
  const [listError, setListError] = useState<InviteError | null>(null);
  const [action, setAction] = useState<{ id: string; kind: "resend" | "revoke" } | null>(null);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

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
    onInvited?.();
    setNote(
      result.mail === "unsent"
        ? "The invitation was saved. The message could not be sent."
        : appearance === "site"
          ? "Invitation sent successfully."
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
        : appearance === "site"
          ? "Invitation resent successfully."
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
    setRevokeId(null);
    setNote(appearance === "site" ? "Invitation revoked successfully." : "The invitation was revoked.");
    await refreshWaiting();
  }

  const errorMessage = error === null ? null : INVITE_ERRORS[error];
  const listMessage = listError === null ? null : INVITE_ERRORS[listError];
  const actionMessage = actionError === null ? null : ACTION_ERRORS[actionError];
  const busy = submitting || action !== null;
  const revokeTarget = waiting.find((item) => item.id === revokeId) ?? null;

  if (appearance === "site") {
    return (
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5" aria-busy={busy}>
        <section className="rounded-[14px] border border-[#86DDB4] bg-[#F0FDF7] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#008A45]">
              <UserPlus aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[21px] font-semibold text-[#0F172A]">Invite a cleaner</h3>
              <p className="mt-1 text-[15px] text-[#64748B]">Send an invitation to a cleaner to join this business.</p>
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Mail aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                id={emailId}
                name="email"
                type="email"
                autoComplete="off"
                placeholder="Enter cleaner email (e.g. cleaner@example.com)"
                value={email}
                disabled={disabled || busy}
                aria-invalid={error === "email" || undefined}
                aria-describedby={errorMessage ? errorId : undefined}
                className="h-12 rounded-[10px] border-[#CBD5E1] bg-white pr-3 pl-9 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8]"
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                  setNote(null);
                }}
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4] sm:px-6"
              disabled={disabled || busy}
            >
              {submitting ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <UserPlus aria-hidden="true" className="size-4" />}
              <span>{submitting ? "Sending…" : "Send invitation"}</span>
            </button>
          </div>
        </section>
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
        <section>
          <div className="mb-3 flex items-center gap-2">
            <h3 className="text-[19px] font-semibold text-[#0F172A]">Waiting invitations</h3>
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F1F5F9] px-2 text-xs font-medium text-[#475569]">
              {waiting.length}
            </span>
          </div>
          {waiting.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-[#64748B]">
              <Mail aria-hidden="true" className="size-4" />
              No pending invitations.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {waiting.map((item) => (
                <li key={item.id} className="flex flex-col gap-3 rounded-[12px] border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-[#E0E7FF] text-sm font-semibold text-[#4338CA]">
                      {invitationInitials(item.email)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold break-all text-[#0F172A]">{item.email}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[#64748B]">
                        <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                        <span>{invitationStatus(item.expiresAt)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 sm:shrink-0">
                    <button
                      type="button"
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:text-[#94A3B8] sm:flex-none"
                      disabled={disabled || busy}
                      aria-label={`Resend invitation for ${item.email}`}
                      onClick={() => void resend(item.id)}
                    >
                      {action?.id === item.id && action.kind === "resend" ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <RefreshCw aria-hidden="true" className="size-4" />}
                      {action?.id === item.id && action.kind === "resend" ? "Resending…" : "Resend"}
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#DC2626] hover:border-[#FECACA] hover:bg-[#FEF2F2] focus-visible:ring-2 focus-visible:ring-[#DC2626] focus-visible:outline-none disabled:cursor-not-allowed disabled:text-[#FECACA] sm:flex-none"
                      disabled={disabled || busy}
                      aria-label={`Revoke invitation for ${item.email}`}
                      onClick={() => setRevokeId(item.id)}
                    >
                      <Ban aria-hidden="true" className="size-4" />
                      Revoke
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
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
        {revokeTarget !== null ? (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 p-4">
            <div role="dialog" aria-modal="true" aria-labelledby={`${id}-revoke-title`} className="w-full max-w-md rounded-[12px] border border-[#E2E8F0] bg-white p-5 shadow-lg">
              <h2 id={`${id}-revoke-title`} className="text-lg font-semibold text-[#0F172A]">Revoke invitation?</h2>
              <p className="mt-2 text-sm text-[#475569]">
                {`Are you sure you want to revoke the invitation sent to ${revokeTarget.email}? The recipient will no longer be able to accept this invitation.`}
              </p>
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-slate-50"
                  onClick={() => setRevokeId(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#FECACA]"
                  disabled={busy}
                  onClick={() => void revoke(revokeTarget.id)}
                >
                  {action?.kind === "revoke" ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <Ban aria-hidden="true" className="size-4" />}
                  {action?.kind === "revoke" ? "Revoking…" : "Revoke invitation"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </form>
    );
  }

  if (appearance === "page") {
    return (
      <form id="invite-cleaner" onSubmit={(event) => void submit(event)} className="@container flex flex-col gap-3 @min-[640px]:gap-4" aria-busy={busy}>
        <section className="rounded-[12px] border border-[#A7F3D0] bg-[#ECFDF5] p-3 @min-[640px]:p-4">
          <div className="flex flex-col gap-3 @min-[720px]:flex-row @min-[720px]:items-center @min-[720px]:gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#009E60] @min-[640px]:size-11">
                <Mail aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold text-[#0F172A] @min-[640px]:text-[18px]">Invite a cleaner</h2>
                <p className="mt-1 text-[13px] text-[#64748B] @min-[640px]:text-sm">Send a join link so they can access the platform.</p>
              </div>
              {onClose !== undefined ? (
                <button
                  type="button"
                  className="ml-auto inline-flex h-11 min-h-11 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-sm font-medium text-[#0F172A] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
                  onClick={onClose}
                >
                  Close
                </button>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3 @min-[720px]:flex-row @min-[720px]:items-center">
              <div className="relative min-w-0 flex-1">
                <label htmlFor={emailId} className="sr-only">Email address</label>
                <Mail aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
                <Input
                  id={emailId}
                  name="email"
                  type="email"
                  autoComplete="off"
                  placeholder="Enter cleaner email address..."
                  value={email}
                  disabled={disabled || busy}
                  aria-invalid={error === "email" || undefined}
                  aria-describedby={errorMessage ? errorId : undefined}
                  className="h-12 rounded-[10px] border-[#CBD5E1] bg-white pr-3 pl-9 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8]"
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError(null);
                    setNote(null);
                  }}
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-12 min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4] @min-[720px]:w-auto"
                disabled={disabled || busy}
              >
                {submitting ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <UserPlus aria-hidden="true" className="size-4" />}
                <span>{submitting ? "Sending…" : "Send invitation"}</span>
              </button>
            </div>
          </div>
        </section>
        {note !== null ? (
          <AnnouncementBanner variant="success" title="Invitation updated" description={note} />
        ) : null}
        {errorMessage !== null ? (
          <div id={errorId}>
            <AnnouncementBanner variant="error" title="Invitation could not be sent" description={errorMessage} />
          </div>
        ) : null}
        <section>
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-[16px] font-semibold text-[#0F172A]">Pending invitations</h3>
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#FFFBEB] px-2 text-xs font-medium text-[#92400E]">
              {waiting.length}
            </span>
          </div>
          {waiting.length === 0 ? (
            <p className="text-sm text-[#64748B]">No pending invitations.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {waiting.map((item) => (
                <li key={item.id} className="flex flex-col gap-3 rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold break-all text-[#0F172A]">{item.email}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-[#92400E]">
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-medium">
                        <Clock aria-hidden="true" className="size-3.5" />
                        Pending
                      </span>
                      <span>{invitationStatus(item.expiresAt)}</span>
                    </p>
                  </div>
                  <div className="flex gap-2 sm:shrink-0">
                    <button
                      type="button"
                      className="inline-flex h-11 min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:text-[#94A3B8] sm:flex-none"
                      disabled={disabled || busy}
                      aria-label={`Resend invitation for ${item.email}`}
                      onClick={() => void resend(item.id)}
                    >
                      {action?.id === item.id && action.kind === "resend" ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <RefreshCw aria-hidden="true" className="size-4" />}
                      {action?.id === item.id && action.kind === "resend" ? "Resending…" : "Resend"}
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-11 min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#DC2626] hover:border-[#FECACA] hover:bg-[#FEF2F2] focus-visible:ring-2 focus-visible:ring-[#DC2626] focus-visible:outline-none disabled:cursor-not-allowed disabled:text-[#FECACA] sm:flex-none"
                      disabled={disabled || busy}
                      aria-label={`Revoke invitation for ${item.email}`}
                      onClick={() => setRevokeId(item.id)}
                    >
                      <Ban aria-hidden="true" className="size-4" />
                      Revoke
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        {actionMessage !== null ? (
          <AnnouncementBanner variant="error" title="Invitation could not be changed" description={actionMessage} />
        ) : null}
        {listMessage !== null ? (
          <AnnouncementBanner variant="error" title="Pending invitations could not be loaded" description={listMessage} />
        ) : null}
        {revokeTarget !== null ? (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 p-4">
            <div role="dialog" aria-modal="true" aria-labelledby={`${id}-revoke-title`} className="w-full max-w-md rounded-[12px] border border-[#E2E8F0] bg-white p-5 shadow-lg">
              <h2 id={`${id}-revoke-title`} className="text-lg font-semibold text-[#0F172A]">Revoke invitation?</h2>
              <p className="mt-2 text-sm text-[#475569]">
                {`Are you sure you want to revoke the invitation sent to ${revokeTarget.email}? The recipient will no longer be able to accept this invitation.`}
              </p>
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-slate-50"
                  onClick={() => setRevokeId(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#FECACA]"
                  disabled={busy}
                  onClick={() => void revoke(revokeTarget.id)}
                >
                  {action?.kind === "revoke" ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <Ban aria-hidden="true" className="size-4" />}
                  {action?.kind === "revoke" ? "Revoking…" : "Revoke invitation"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </form>
    );
  }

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
    const row = item as { id?: unknown; email?: unknown; expiresAt?: unknown };
    if (typeof row.id !== "string" || typeof row.email !== "string") continue;
    invitations.push({
      id: row.id,
      email: row.email,
      expiresAt: typeof row.expiresAt === "string" ? row.expiresAt : null,
    });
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

function invitationInitials(email: string): string {
  const local = email.split("@")[0] ?? "";
  const letters = local.replace(/[^a-zA-Z0-9]/g, "");
  return (letters.slice(0, 2) || "?").toUpperCase();
}

function invitationStatus(expiresAt: string | null): string {
  if (expiresAt === null) return "Invitation sent · Waiting for response";
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return "Invitation sent · Waiting for response";
  const formatted = new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  return `Invitation sent · Waiting for response · Expires ${formatted}`;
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
