import { useEffect, useId, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Search,
  Shield,
  UserPlus,
  X,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";
import { CleanerAvatar } from "./shift-display";

export type AssignedSupervisor = {
  userId: string;
  name: string;
  email: string;
};

export type SupervisorChoice = {
  userId: string;
  name: string;
  email: string;
  assignedSiteCount: number;
};

type LoadError = "session" | "closed" | "unavailable" | "site";
type AssignError = "site" | "supervisor" | "session" | "closed" | "unavailable" | "forbidden" | "conflict";

const ASSIGN_ERRORS: Record<AssignError, string> = {
  site: "Unable to update the supervisor. Please try again.",
  supervisor: "This supervisor is no longer available for assignment. Please select another supervisor.",
  session: "This session cannot set a supervisor. Sign in again.",
  closed: "This business cannot set a supervisor right now.",
  unavailable: "Unable to update the supervisor. Please try again.",
  forbidden: "You do not have permission to change the supervisor for this site.",
  conflict: "The assigned supervisor has changed. Refresh the information and try again.",
};

export function SiteSupervisorsTab({
  sessionId,
  membershipId,
  siteId,
  siteName,
  disabled = false,
  onAssigned,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  disabled?: boolean;
  onAssigned: (supervisorName: string) => void;
}) {
  const titleId = useId();
  const [assigned, setAssigned] = useState<AssignedSupervisor | null>(null);
  const [supervisors, setSupervisors] = useState<SupervisorChoice[] | null>(null);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AssignError | null>(null);
  const { notify } = usePageNotification();
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setSelecting(false);
    setQuery("");
    setChoice("");
    setConfirming(false);
    setError(null);
  }, [siteId]);

  useEffect(() => {
    let cancelled = false;
    void requestSupervisors(sessionId, membershipId, siteId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setLoadError(result.error);
        setAssigned(null);
        setSupervisors(null);
        return;
      }
      setLoadError(null);
      setAssigned(result.assigned);
      setSupervisors(result.supervisors);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, siteId, reloadKey]);

  const needle = query.trim().toLowerCase();
  const visible = (supervisors ?? []).filter((supervisor) => matchesSearch(supervisor, needle));
  const selected = (supervisors ?? []).find((supervisor) => supervisor.userId === choice) ?? null;
  const replacing = assigned !== null;

  function openSelection() {
    setSelecting(true);
    setChoice("");
    setQuery("");
    setError(null);
  }

  function cancelSelection() {
    setSelecting(false);
    setChoice("");
    setQuery("");
    setConfirming(false);
    setError(null);
  }

  async function confirmAssign() {
    if (submitting || selected === null || disabled) return;
    setSubmitting(true);
    setError(null);
    const result = await requestAssign(
      sessionId,
      membershipId,
      siteId,
      selected.userId,
      assigned?.userId ?? null,
    );
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      if (result.error === "conflict" || result.error === "supervisor") {
        setReloadKey((value) => value + 1);
      }
      return;
    }
    setConfirming(false);
    setSelecting(false);
    setChoice("");
    setQuery("");
    notify({
      variant: "success",
      title: result.replaced ? "Supervisor updated successfully" : "Supervisor assigned successfully",
      description: result.replaced
        ? `${result.supervisorName} is now the supervisor for this site.`
        : `${result.supervisorName} is now assigned to this site.`,
    });
    setAssigned({
      userId: selected.userId,
      name: result.supervisorName,
      email: result.supervisorEmail,
    });
    onAssigned(result.supervisorName);
    setReloadKey((value) => value + 1);
  }

  if (loadError !== null) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertCircle aria-hidden="true" />
        <AlertDescription>
          {loadError === "session"
            ? "This session cannot show supervisors. Sign in again."
            : loadError === "closed"
              ? "This business cannot show supervisors right now."
              : "Supervisors could not be loaded. Try again."}
        </AlertDescription>
      </Alert>
    );
  }

  if (supervisors === null) {
    return <p role="status" className="text-sm text-slate-500">Loading supervisors…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {error !== null && !confirming ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{ASSIGN_ERRORS[error]}</AlertDescription>
        </Alert>
      ) : null}

      {assigned !== null ? (
        <section className="rounded-[12px] border border-[#A7F3D0] bg-[#ECFDF5] p-4">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#D1FAE5] text-[#047857]">
              <Shield aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#0F172A]">Assigned supervisor</h3>
              <p className="mt-0.5 text-sm text-[#047857]">The supervisor responsible for this site.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded-[12px] border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-center">
            <CleanerAvatar name={assigned.name} email={assigned.email} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-[#0F172A]">{assigned.email}</p>
              <p className="mt-0.5 text-sm text-[#64748B]">
                {displayName(assigned)} · Supervisor
              </p>
            </div>
            <span className="inline-flex w-fit shrink-0 items-center gap-1 self-start rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[13px] font-medium text-[#008A45]">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              Assigned
            </span>
            <Button type="button" variant="outline" disabled={disabled || selecting} onClick={openSelection}>
              <ArrowLeftRight aria-hidden="true" />
              Change supervisor
            </Button>
          </div>
        </section>
      ) : (
        <AnnouncementBanner
          variant="warning"
          title="No supervisor assigned"
          description="Assign a supervisor to manage this site."
          action={{
            label: "Assign supervisor",
            icon: <UserPlus aria-hidden="true" className="size-4" />,
            onClick: openSelection,
            disabled: disabled || selecting,
          }}
        />
      )}

      {selecting ? (
        <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#0F172A]">Available supervisors</h3>
              <p className="mt-0.5 text-sm text-[#64748B]">Select another supervisor to assign to this site.</p>
            </div>
            <div className="relative w-full lg:max-w-xs">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                aria-label="Search supervisors"
                className="h-11 rounded-[10px] border-[#CBD5E1] bg-white pr-10 pl-9 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8]"
                placeholder="Search supervisors..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query !== "" ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-slate-100"
                  onClick={() => setQuery("")}
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </div>
          </div>

          {supervisors.length === 0 ? (
            <p className="mt-4 text-sm text-[#64748B]">No eligible supervisors are available for assignment.</p>
          ) : visible.length === 0 ? (
            <p className="mt-4 text-sm text-[#64748B]">No supervisors match your search.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="Available supervisors">
              {visible.map((supervisor) => {
                const current = choice === supervisor.userId;
                return (
                  <li key={supervisor.userId}>
                    <label
                      className={`flex cursor-pointer items-center gap-3 rounded-[12px] border p-3 ${
                        current ? "border-[#A7F3D0] bg-[#ECFDF5]" : "border-[#E2E8F0] bg-white hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`site-supervisor-${siteId}`}
                        className="size-4 accent-[#009E60]"
                        checked={current}
                        onChange={() => setChoice(supervisor.userId)}
                      />
                      <CleanerAvatar name={supervisor.name} email={supervisor.email} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[#0F172A]">{supervisor.email}</span>
                        <span className="mt-0.5 block text-sm text-[#64748B]">
                          {displayName(supervisor)} · Supervisor
                        </span>
                      </span>
                      <span
                        className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                          supervisor.assignedSiteCount === 0
                            ? "bg-[#D1FAE5] text-[#047857]"
                            : "bg-[#DBEAFE] text-[#1D4ED8]"
                        }`}
                      >
                        {assignmentLabel(supervisor.assignedSiteCount)}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={submitting} onClick={cancelSelection}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={disabled || submitting || selected === null}
              onClick={() => {
                setError(null);
                setConfirming(true);
              }}
            >
              Assign supervisor
            </Button>
          </div>
        </section>
      ) : null}

      {confirming && selected !== null ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="w-full max-w-md rounded-[12px] border border-[#E2E8F0] bg-white p-5 shadow-lg"
          >
            <h2 id={titleId} className="text-lg font-semibold text-[#0F172A]">
              {replacing ? "Change assigned supervisor?" : "Assign supervisor?"}
            </h2>
            <p className="mt-2 text-sm text-[#475569]">
              {replacing && assigned !== null
                ? `${displayName(assigned)} is currently responsible for ${siteName}. Assigning ${displayName(selected)} will replace ${displayName(assigned)} as the supervisor responsible for this site.`
                : `${displayName(selected)} will become the supervisor responsible for ${siteName}.`}
            </p>
            <p className="mt-3 text-sm text-[#475569]">
              Current supervisor: {assigned === null ? "None" : displayName(assigned)}
            </p>
            <p className="mt-1 text-sm text-[#475569]">Proposed supervisor: {displayName(selected)}</p>
            {replacing ? (
              <p className="mt-3 text-sm text-[#047857]">
                The site&apos;s existing shifts, cleaner assignments and attendance records will remain unchanged.
              </p>
            ) : null}
            {error !== null ? (
              <p role="alert" className="mt-3 text-sm text-[#DC2626]">{ASSIGN_ERRORS[error]}</p>
            ) : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-[#94A3B8]"
                disabled={submitting}
                onClick={() => {
                  setConfirming(false);
                  setError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#009E60] px-4 text-sm font-medium text-white hover:bg-[#008552] disabled:cursor-not-allowed disabled:bg-[#86DDB4]"
                disabled={submitting}
                onClick={() => void confirmAssign()}
              >
                {submitting ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : null}
                {submitting ? "Saving…" : replacing ? "Confirm change" : "Confirm assignment"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function displayName(person: { name: string; email: string }): string {
  const name = person.name.trim();
  return name === "" ? person.email : name;
}

function assignmentLabel(count: number): string {
  if (count <= 0) return "Available";
  if (count === 1) return "Assigned to 1 site";
  return `Assigned to ${count} sites`;
}

function matchesSearch(supervisor: SupervisorChoice, needle: string): boolean {
  if (needle === "") return true;
  const parts = supervisor.name.trim().toLowerCase().split(/\s+/).filter((part) => part !== "");
  return (
    supervisor.name.toLowerCase().includes(needle) ||
    supervisor.email.toLowerCase().includes(needle) ||
    parts.some((part) => part.includes(needle))
  );
}

async function requestSupervisors(
  sessionId: string,
  membershipId: string,
  siteId: string,
): Promise<{ assigned: AssignedSupervisor | null; supervisors: SupervisorChoice[] } | { error: LoadError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/supervisors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; assigned?: unknown; supervisors?: unknown; error?: unknown };
  try {
    body = (await response.json()) as {
      outcome?: unknown;
      assigned?: unknown;
      supervisors?: unknown;
      error?: unknown;
    };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.supervisors)) {
    const supervisors: SupervisorChoice[] = [];
    for (const item of body.supervisors) {
      const choice = readChoice(item);
      if (choice !== null) supervisors.push(choice);
    }
    return { assigned: readAssigned(body.assigned), supervisors };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "site") return { error: "site" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestAssign(
  sessionId: string,
  membershipId: string,
  siteId: string,
  supervisorUserId: string,
  expectedSupervisorUserId: string | null,
): Promise<{ supervisorName: string; supervisorEmail: string; replaced: boolean } | { error: AssignError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/supervisor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        membershipId,
        siteId,
        supervisorUserId,
        expectedSupervisorUserId,
      }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: {
    outcome?: unknown;
    supervisorName?: unknown;
    supervisorEmail?: unknown;
    replaced?: unknown;
    error?: unknown;
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (
    payload.outcome === "assigned" &&
    typeof payload.supervisorName === "string" &&
    typeof payload.supervisorEmail === "string"
  ) {
    return {
      supervisorName: payload.supervisorName,
      supervisorEmail: payload.supervisorEmail,
      replaced: payload.replaced === true,
    };
  }
  if (
    payload.error === "site" ||
    payload.error === "supervisor" ||
    payload.error === "session" ||
    payload.error === "forbidden" ||
    payload.error === "conflict"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readAssigned(value: unknown): AssignedSupervisor | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record["userId"] !== "string" ||
    typeof record["name"] !== "string" ||
    typeof record["email"] !== "string"
  ) {
    return null;
  }
  return { userId: record["userId"], name: record["name"], email: record["email"] };
}

function readChoice(value: unknown): SupervisorChoice | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record["userId"] !== "string" ||
    typeof record["name"] !== "string" ||
    typeof record["email"] !== "string" ||
    typeof record["assignedSiteCount"] !== "number"
  ) {
    return null;
  }
  return {
    userId: record["userId"],
    name: record["name"],
    email: record["email"],
    assignedSiteCount: record["assignedSiteCount"],
  };
}
