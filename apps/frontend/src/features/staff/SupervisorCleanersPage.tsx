import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  CircleCheck,
  CircleMinus,
  Filter,
  Mail,
  MapPin,
  UserPlus,
  Users,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { shell } from "../../shell";
import { CleanerAvatar, ShiftSearchInput } from "../sites/shift-display";
import { requestEmployees, type Employee } from "./EmployeeList";
import { InviteCleaner } from "./InviteCleaner";

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

const INVITE_EMAIL_ID = "cleaner-invite-email";

export function SupervisorCleanersPage({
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
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [error, setError] = useState<"session" | "closed" | "unavailable" | null>(null);
  const [siteCounts, setSiteCounts] = useState<Map<string, number> | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setEmployees(null);
    setError(null);
    setSiteCounts(null);
    void requestEmployees(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setEmployees(null);
        return;
      }
      setError(null);
      setEmployees(result.employees.filter((employee) => employee.role === "Cleaner"));
    });
    void requestAssignedSiteCounts(sessionId, membershipId).then((counts) => {
      if (!cancelled) setSiteCounts(counts);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey, reloadKey]);

  const cleaners = employees ?? [];
  const needle = query.trim().toLowerCase();
  const visible = useMemo(() => {
    return cleaners.filter((cleaner) => {
      if (statusFilter === "ACTIVE" && cleaner.deactivated) return false;
      if (statusFilter === "INACTIVE" && !cleaner.deactivated) return false;
      if (needle === "") return true;
      return `${cleaner.name} ${cleaner.email}`.toLowerCase().includes(needle);
    });
  }, [cleaners, needle, statusFilter]);

  const filtering = needle !== "" || statusFilter !== "ALL";
  const errorMessage =
    error === "session"
      ? "This session cannot show cleaners. Sign in again."
      : error === "closed"
        ? "This business cannot show cleaners right now."
        : error === "unavailable"
          ? "Cleaners could not be loaded. Try again."
          : null;

  function focusInvite() {
    const section = document.getElementById("invite-cleaner");
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    const input = document.getElementById(INVITE_EMAIL_ID);
    if (input instanceof HTMLInputElement) input.focus();
  }

  return (
    <section className="@container flex flex-col gap-4">
      <div className="flex flex-col gap-3 @min-[640px]:flex-row @min-[640px]:items-start @min-[640px]:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#009E60]">
            <Users aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Cleaners</h1>
            <p className="text-sm text-[#64748B]">People in this business.</p>
          </div>
        </div>
        <button
          type="button"
          disabled={disabled}
          className="inline-flex h-11 min-h-11 items-center justify-center gap-2 self-start rounded-[10px] bg-[#009E60] px-4 text-sm font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4]"
          onClick={focusInvite}
        >
          <UserPlus aria-hidden="true" className="size-4" />
          <span>Invite cleaner</span>
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-[12px] border border-[#E2E8F0] bg-white p-3 @min-[640px]:flex-row @min-[640px]:items-center">
        <ShiftSearchInput
          label="Search cleaners"
          placeholder="Search cleaners by name or email..."
          value={query}
          onChange={setQuery}
        />
        <div className="relative @min-[640px]:w-48">
          <Filter aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
          <select
            aria-label="Cleaner status"
            className="h-12 w-full appearance-none rounded-[10px] border border-[#CBD5E1] bg-white pr-9 pl-9 text-sm font-medium text-[#0F172A] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-[#64748B]" />
        </div>
      </div>

      {employees === null && error === null ? (
        <div className="flex flex-col gap-3" role="status" aria-label="Loading cleaners">
          <div className="h-6 w-28 animate-pulse rounded bg-slate-200" />
          <div className="h-[76px] animate-pulse rounded-[12px] border border-[#E2E8F0] bg-white" />
          <div className="h-[76px] animate-pulse rounded-[12px] border border-[#E2E8F0] bg-white" />
        </div>
      ) : null}

      {errorMessage !== null ? (
        <AnnouncementBanner
          variant="error"
          title="Cleaners could not be loaded"
          description={errorMessage}
          action={{
            label: "Try again",
            tone: "neutral",
            onClick: () => setReloadKey((value) => value + 1),
          }}
        />
      ) : null}

      {employees !== null ? (
        <>
          <div>
            <h2 className="text-lg font-semibold text-[#0F172A]">
              {visible.length} {visible.length === 1 ? "Cleaner" : "Cleaners"}
            </h2>
            {filtering ? (
              <p className="text-sm text-[#64748B]">
                {`Showing ${visible.length} of ${cleaners.length} ${cleaners.length === 1 ? "cleaner" : "cleaners"}.`}
              </p>
            ) : null}
          </div>

          {cleaners.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[#E2E8F0] bg-white px-4 py-8 text-center">
              <Users aria-hidden="true" className="mx-auto size-8 text-[#009E60]" />
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">No cleaners yet</h3>
              <p className="mt-1 text-sm text-[#64748B]">Invite a cleaner to get started.</p>
              <button
                type="button"
                disabled={disabled}
                className="mt-4 inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-4 text-sm font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4]"
                onClick={focusInvite}
              >
                <UserPlus aria-hidden="true" className="size-4" />
                Invite cleaner
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-[12px] border border-[#E2E8F0] bg-white px-4 py-5">
              <p className="text-sm text-[#64748B]">No cleaners match your search.</p>
              <button
                type="button"
                className="text-sm font-medium text-[#009E60] hover:underline"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("ALL");
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {visible.map((cleaner) => (
                <li key={cleaner.membershipId}>
                  <CleanerCard
                    cleaner={cleaner}
                    siteCount={
                      siteCounts === null
                        ? undefined
                        : (siteCounts.get(cleaner.email.trim().toLowerCase()) ?? 0)
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      <InviteCleaner
        sessionId={sessionId}
        membershipId={membershipId}
        disabled={disabled}
        refreshKey={refreshKey}
        appearance="page"
        emailFieldId={INVITE_EMAIL_ID}
      />
    </section>
  );
}

function CleanerCard({ cleaner, siteCount }: { cleaner: Employee; siteCount: number | undefined }) {
  const title = cleanerTitle(cleaner);
  const email = cleaner.email.trim();
  const showEmail = email !== "" && title.toLowerCase() !== email.toLowerCase();
  const inactive = cleaner.deactivated;

  return (
    <article className="rounded-[12px] border border-[#E2E8F0] bg-white p-3 @min-[720px]:p-4">
      <div className="flex flex-col gap-3 @min-[720px]:flex-row @min-[720px]:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <CleanerAvatar name={cleaner.name} email={cleaner.email} size={44} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold break-words text-[#0F172A]">{title}</p>
            <p className="text-sm text-[#64748B]">Cleaner</p>
            {showEmail ? (
              <p className="mt-0.5 flex items-start gap-1.5 text-sm break-all text-[#64748B]">
                <Mail aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {email}
              </p>
            ) : null}
            {cleaner.phone !== null && cleaner.phone !== "" ? (
              <p className="mt-0.5 text-sm text-[#64748B]">{cleaner.phone}</p>
            ) : null}
            {profileLine(cleaner) !== null ? (
              <p className="mt-0.5 text-sm text-[#64748B]">{profileLine(cleaner)}</p>
            ) : null}
            {emergencyContact(cleaner) !== null ? (
              <p className="mt-0.5 text-sm text-[#64748B]">{emergencyContact(cleaner)}</p>
            ) : null}
          </div>
        </div>
        {siteCount !== undefined ? (
          <div className="flex min-w-0 items-center gap-2 border-[#E2E8F0] @min-[720px]:w-44 @min-[720px]:border-l @min-[720px]:pl-4">
            <MapPin aria-hidden="true" className="size-4 shrink-0 text-[#64748B]" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0F172A]">
                {siteCount === 0 ? "No assigned sites" : `${siteCount} ${siteCount === 1 ? "site" : "sites"}`}
              </p>
              <p className="text-xs text-[#64748B]">Assigned to sites</p>
            </div>
          </div>
        ) : null}
        <span
          className={`inline-flex shrink-0 items-center gap-1 self-start rounded-full px-2.5 py-1 text-[13px] font-medium @min-[720px]:self-center ${
            inactive ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#D1FAE5] text-[#047857]"
          }`}
        >
          {inactive ? <CircleMinus aria-hidden="true" className="size-3.5" /> : <CircleCheck aria-hidden="true" className="size-3.5" />}
          {inactive ? "Inactive" : "Active"}
        </span>
      </div>
    </article>
  );
}

function cleanerTitle(cleaner: Employee): string {
  const name = cleaner.name.trim();
  const email = cleaner.email.trim();
  if (name === "" || name.toLowerCase() === email.toLowerCase()) return email === "" ? "Cleaner" : email;
  return name;
}

function profileLine(cleaner: Employee): string | null {
  const profile = cleaner.profile;
  if (profile === null) return null;
  const parts: string[] = [];
  if (profile.employeeNumber !== null && profile.employeeNumber !== "") parts.push(`No. ${profile.employeeNumber}`);
  if (profile.employmentStatus !== undefined && profile.employmentStatus !== "") parts.push(profile.employmentStatus);
  return parts.length === 0 ? null : parts.join(" · ");
}

function emergencyContact(cleaner: Employee): string | null {
  const profile = cleaner.profile;
  if (profile === null) return null;
  if (
    (profile.emergencyContactName === null || profile.emergencyContactName === "") &&
    (profile.emergencyContactPhone === null || profile.emergencyContactPhone === "")
  ) {
    return null;
  }
  const parts = ["Emergency contact"];
  if (profile.emergencyContactName !== null && profile.emergencyContactName !== "") {
    parts.push(profile.emergencyContactName);
  }
  if (profile.emergencyContactPhone !== null && profile.emergencyContactPhone !== "") {
    parts.push(profile.emergencyContactPhone);
  }
  return parts.join(" · ");
}

async function requestAssignedSiteCounts(
  sessionId: string,
  membershipId: string,
): Promise<Map<string, number> | null> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return null;
  }
  let body: { outcome?: unknown; shifts?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; shifts?: unknown };
  } catch {
    return null;
  }
  if (body.outcome !== "listed" || !Array.isArray(body.shifts)) return null;
  const sitesByEmail = new Map<string, Set<string>>();
  for (const item of body.shifts) {
    if (item === null || typeof item !== "object") continue;
    const shift = item as { siteId?: unknown; assignments?: unknown };
    if (typeof shift.siteId !== "string" || !Array.isArray(shift.assignments)) continue;
    for (const assignment of shift.assignments) {
      if (assignment === null || typeof assignment !== "object") continue;
      const row = assignment as { cleanerEmail?: unknown; assignmentStatus?: unknown };
      if (typeof row.cleanerEmail !== "string") continue;
      if (row.assignmentStatus === "ENDED") continue;
      const email = row.cleanerEmail.trim().toLowerCase();
      if (email === "") continue;
      const sites = sitesByEmail.get(email) ?? new Set<string>();
      sites.add(shift.siteId);
      sitesByEmail.set(email, sites);
    }
  }
  return new Map([...sitesByEmail.entries()].map(([email, sites]) => [email, sites.size]));
}
