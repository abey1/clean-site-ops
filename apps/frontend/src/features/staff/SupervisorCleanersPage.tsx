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
  const compactSearch = useCompactSearch();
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

  const filterActive = statusFilter !== "ALL";
  const filterLabel =
    statusFilter === "ACTIVE" ? "Active" : statusFilter === "INACTIVE" ? "Inactive" : "All statuses";

  return (
    <section className="@container -mx-1 flex flex-col gap-3 @min-[480px]:mx-0 @min-[640px]:gap-4">
      <div className="flex items-start justify-between gap-2 @min-[640px]:gap-3">
        <div className="flex min-w-0 items-start gap-2 @min-[480px]:gap-3">
          <span className="hidden size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#D1FAE5] text-[#009E60] @min-[360px]:inline-flex @min-[480px]:size-11 @min-[480px]:rounded-[12px]">
            <Users aria-hidden="true" className="size-4 @min-[480px]:size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[21px] font-semibold tracking-tight text-[#0F172A] @min-[480px]:text-2xl">Cleaners</h1>
            <p className="text-[12px] text-[#64748B] @min-[480px]:text-sm">People in this business.</p>
          </div>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label="Invite cleaner"
          className="inline-flex h-11 min-h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-3 text-sm font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4] @min-[480px]:px-4"
          onClick={focusInvite}
        >
          <UserPlus aria-hidden="true" className="size-4" />
          <span className="@min-[480px]:hidden">Invite</span>
          <span className="hidden @min-[480px]:inline">Invite cleaner</span>
        </button>
      </div>

      <div className="flex items-center gap-2 @min-[640px]:rounded-[12px] @min-[640px]:border @min-[640px]:border-[#E2E8F0] @min-[640px]:bg-white @min-[640px]:p-3">
        <ShiftSearchInput
          label="Search cleaners"
          placeholder={compactSearch ? "Search cleaners..." : "Search cleaners by name or email..."}
          value={query}
          onChange={setQuery}
          inputClassName="h-11 @min-[640px]:h-12"
        />
        <div
          className={`relative size-11 shrink-0 rounded-[10px] focus-within:ring-2 focus-within:ring-[#009E60] @min-[640px]:hidden ${
            filterActive ? "bg-[#ECFDF5]" : "bg-white"
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-flex size-11 items-center justify-center rounded-[10px] border text-[#0F172A] ${
              filterActive ? "border-[#059669] bg-[#ECFDF5] text-[#047857]" : "border-[#E2E8F0] bg-white"
            }`}
          >
            <Filter className="size-4" />
          </span>
          <select
            aria-label={`Cleaner status, ${filterLabel}`}
            className="absolute inset-0 h-11 w-11 cursor-pointer opacity-0"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
        <div className="relative hidden @min-[640px]:block @min-[640px]:w-48">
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
          <div className="mt-0">
            <h2 className="text-[16px] font-semibold text-[#0F172A]">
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
            <ul className="flex flex-col gap-2 @min-[640px]:gap-3">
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

  const status = (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium @min-[640px]:px-2.5 @min-[640px]:py-1 @min-[640px]:text-[13px] ${
        inactive ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#D1FAE5] text-[#047857]"
      }`}
    >
      {inactive ? <CircleMinus aria-hidden="true" className="size-3.5" /> : <CircleCheck aria-hidden="true" className="size-3.5" />}
      {inactive ? "Inactive" : "Active"}
    </span>
  );

  return (
    <article className="@container rounded-[12px] border border-[#E2E8F0] bg-white p-3 @min-[720px]:p-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-2 @min-[720px]:grid-cols-[auto_minmax(0,1fr)_auto_auto] @min-[720px]:items-center @min-[720px]:gap-x-3">
        <div className="row-span-2 @min-[720px]:row-span-1">
          <span className="@min-[640px]:hidden">
            <CleanerAvatar name={cleaner.name} email={cleaner.email} size={38} />
          </span>
          <span className="hidden @min-[640px]:inline">
            <CleanerAvatar name={cleaner.name} email={cleaner.email} size={44} />
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold break-words text-[#0F172A] @min-[640px]:text-[15px]">{title}</p>
          <p className="text-[12px] text-[#64748B] @min-[640px]:text-sm">Cleaner</p>
          {showEmail ? (
            <p className="mt-0.5 flex items-start gap-1.5 text-[12px] break-all text-[#64748B] @min-[640px]:text-sm">
              <Mail aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {email}
            </p>
          ) : null}
          {cleaner.phone !== null && cleaner.phone !== "" ? (
            <p className="mt-0.5 hidden text-sm text-[#64748B] @min-[640px]:block">{cleaner.phone}</p>
          ) : null}
          {profileLine(cleaner) !== null ? (
            <p className="mt-0.5 hidden text-sm text-[#64748B] @min-[640px]:block">{profileLine(cleaner)}</p>
          ) : null}
          {emergencyContact(cleaner) !== null ? (
            <p className="mt-0.5 hidden text-sm text-[#64748B] @min-[640px]:block">{emergencyContact(cleaner)}</p>
          ) : null}
        </div>
        <div className="col-start-3 row-start-1 hidden @min-[480px]:block @min-[720px]:col-start-4">{status}</div>
        {siteCount !== undefined ? (
          <div className="col-start-2 row-start-2 flex min-w-0 items-center gap-1.5 @min-[720px]:col-start-3 @min-[720px]:row-start-1 @min-[720px]:w-44 @min-[720px]:border-l @min-[720px]:border-[#E2E8F0] @min-[720px]:pl-4">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-[#64748B] @min-[640px]:size-4" />
            <p className="min-w-0 text-[12px] font-medium text-[#0F172A] @min-[640px]:hidden">
              {siteCount === 0
                ? "No assigned sites"
                : `${siteCount} assigned ${siteCount === 1 ? "site" : "sites"}`}
            </p>
            <div className="hidden min-w-0 @min-[640px]:block">
              <p className="text-sm font-semibold text-[#0F172A]">
                {siteCount === 0 ? "No assigned sites" : `${siteCount} ${siteCount === 1 ? "site" : "sites"}`}
              </p>
              <p className="text-xs text-[#64748B]">Assigned to sites</p>
            </div>
          </div>
        ) : (
          <div className="col-start-2 row-start-2 @min-[480px]:hidden" />
        )}
        <div className="col-start-3 row-start-2 justify-self-end @min-[480px]:hidden">{status}</div>
      </div>
    </article>
  );
}

function useCompactSearch(): boolean {
  const [compact, setCompact] = useState(() => !window.matchMedia("(min-width: 640px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 640px)");
    const update = () => setCompact(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return compact;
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
