import { useEffect, useState } from "react";
import { Ban, ChevronRight, RefreshCw } from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Button } from "@/components/ui/button";
import { PageNotificationHost, usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";
import { InviteCleaner } from "./InviteCleaner";
import { InviteSupervisor } from "./InviteSupervisor";

type Invitation = {
  id: string;
  email: string;
  role: "Cleaner" | "Supervisor";
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
  createdAt: string;
};

export function StaffInvitations({
  sessionId,
  membershipId,
  disabled,
  refreshKey,
}: {
  sessionId: string;
  membershipId: string;
  disabled: boolean;
  refreshKey: number;
}) {
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { notify } = usePageNotification();

  useEffect(() => {
    let cancelled = false;
    void loadInvitations(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(true);
        setInvitations([]);
        return;
      }
      setError(false);
      setInvitations(result.invitations);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey, reloadKey]);

  return (
    <section className="flex min-w-0 flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Staff invitations</h1>
        <p className="text-sm text-[#64748B]">Invite a cleaner or a supervisor. They set their own password from the invitation.</p>
      </header>
      <PageNotificationHost />
      {error ? <AnnouncementBanner variant="error" title="Invitations could not be loaded" description="Try again in a moment." /> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <h2 className="text-base font-semibold text-[#0F172A]">Invite cleaner</h2>
          <p className="mb-3 text-sm text-[#64748B]">Invite a new cleaning staff member.</p>
          <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={disabled} refreshKey={reloadKey} onInvited={() => setReloadKey((value) => value + 1)} />
        </article>
        <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <h2 className="text-base font-semibold text-[#0F172A]">Invite supervisor</h2>
          <p className="mb-3 text-sm text-[#64748B]">Invite a new supervisory staff member.</p>
          <InviteSupervisor sessionId={sessionId} membershipId={membershipId} disabled={disabled} onInvited={() => setReloadKey((value) => value + 1)} />
        </article>
      </div>
      <div>
        <h2 className="mb-2 text-base font-semibold text-[#0F172A]">Invitation history</h2>
        {invitations === null ? <p role="status">Loading invitations…</p> : null}
        {invitations !== null && invitations.length === 0 ? <p role="status" className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white px-4 py-5 text-sm text-[#64748B]">No staff invitations yet.</p> : null}
        <ul className="flex flex-col gap-2">
          {(invitations ?? []).map((invitation) => (
            <li key={invitation.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-3 py-3 sm:flex-row sm:items-center">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#E0E7FF] text-xs font-semibold text-[#3730A3]">{invitation.email.slice(0, 2).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-[#0F172A]">{invitation.email}</span>
                <span className="block text-xs text-[#64748B]">{invitation.role} · {invitation.status.charAt(0) + invitation.status.slice(1).toLowerCase()} · {formatWhen(invitation.createdAt)}</span>
              </span>
              {invitation.status === "PENDING" ? (
                <span className="flex gap-2">
                  <Button type="button" variant="outline" disabled={disabled} onClick={() => void changeInvitation(sessionId, membershipId, invitation, "resend").then((message) => { notify({ variant: message.includes("could not") ? "error" : "success", title: message.includes("could not") ? "Unable to update invitation" : "Invitation sent successfully", description: message }); setReloadKey((value) => value + 1); })}>
                    <RefreshCw aria-hidden="true" className="size-4" />
                    Resend
                  </Button>
                  <Button type="button" variant="outline" disabled={disabled} onClick={() => void changeInvitation(sessionId, membershipId, invitation, "revoke").then((message) => { notify({ variant: message.includes("could not") ? "error" : "success", title: message.includes("could not") ? "Unable to cancel invitation" : "Invitation cancelled successfully", description: message }); setReloadKey((value) => value + 1); })}>
                    <Ban aria-hidden="true" className="size-4" />
                    Cancel
                  </Button>
                </span>
              ) : (
                <ChevronRight aria-hidden="true" className="hidden size-4 text-[#94A3B8] sm:block" />
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

async function loadInvitations(sessionId: string, membershipId: string): Promise<{ invitations: Invitation[] } | { error: true }> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/invitation/staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; invitations?: Invitation[] };
    if (payload.outcome !== "listed" || !Array.isArray(payload.invitations)) return { error: true };
    return { invitations: payload.invitations };
  } catch {
    return { error: true };
  }
}

async function changeInvitation(
  sessionId: string,
  membershipId: string,
  invitation: Invitation,
  action: "resend" | "revoke",
): Promise<string> {
  const rolePath = invitation.role === "Supervisor" ? "supervisor" : "cleaner";
  const response = await fetch(`${shell.apiBaseUrl}/invitation/${rolePath}/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId, invitationId: invitation.id }),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  if (payload.outcome === "resent") return `The ${invitation.role.toLowerCase()} invitation was resent.`;
  if (payload.outcome === "revoked") return `The ${invitation.role.toLowerCase()} invitation was cancelled.`;
  return "The invitation could not be changed.";
}
