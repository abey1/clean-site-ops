import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Calendar,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Clock,
  Ellipsis,
  Hash,
  History,
  House,
  ListFilter,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Search,
  UserRound,
  Wrench,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Input } from "@/components/ui/input";
import { PageNotificationHost } from "../shell/page-notification";
import type { WorkspaceSection } from "../shell/RoleWorkspace";
import { requestAttendanceHistory, type HistoryRow } from "../attendance/attendance-api";
import { nextEligibleShift } from "../attendance/next-shift";
import { formatDurationMinutes } from "../attendance/shift-countdown";
import { useShiftCountdown } from "../attendance/use-shift-countdown";
import { CleanerReports } from "../public-report/CleanerReports";
import { SubmitInspectionResponse } from "../inspections/SubmitInspectionResponse";
import { AttendanceHistory } from "./AttendanceHistory";
import { forgetCleanerColleague, rememberCleanerColleague, rememberCleanerSite } from "./cleaner-site-context";
import { orderedDayLabels, type ShiftDay } from "./shift-display";
import {
  OverviewSkeleton,
  OverviewSummaryCard,
  SiteActionButton,
  SiteActionsPanel,
  SiteHeaderArt,
  SiteInfoPanel,
} from "./site-overview";
import { shell } from "../../shell";

type DayOfWeek = ShiftDay;
type BoardTab = "overview" | "shifts" | "tasks" | "history" | "more";
type SiteFilter = "CURRENT" | "PREVIOUS" | "ALL";

type AssignedShift = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  timezone: string;
  siteStatus: "DRAFT" | "ACTIVE" | "INACTIVE";
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  accessInstructions: string | null;
  supervisorUserId: string | null;
  supervisorName: string | null;
  supervisorEmail: string | null;
  supervisorPhone: string | null;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  scheduleStatus: "ACTIVE" | "PAUSED" | "CANCELLED";
  startDate: string;
  endDate: string | null;
  assignmentStatus: "ACTIVE" | "PAUSED" | "ENDED";
};

type CleanerSite = {
  id: string;
  siteName: string;
  siteCode: string;
  timezone: string;
  siteStatus: AssignedShift["siteStatus"];
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  accessInstructions: string | null;
  supervisorUserId: string | null;
  supervisorName: string | null;
  supervisorEmail: string | null;
  supervisorPhone: string | null;
  assignments: AssignedShift[];
};

const TABS: Array<{ id: BoardTab; label: string; shortLabel: string; icon: typeof House }> = [
  { id: "overview", label: "Overview", shortLabel: "Overview", icon: House },
  { id: "shifts", label: "Shifts", shortLabel: "Shifts", icon: Calendar },
  { id: "tasks", label: "Tasks", shortLabel: "Tasks", icon: ClipboardCheck },
  { id: "history", label: "History", shortLabel: "History", icon: History },
  { id: "more", label: "More", shortLabel: "More", icon: Ellipsis },
];
const TAB_IDS = TABS.map((item) => item.id);

export function CleanerSitesPage({
  sessionId,
  membershipId,
  onSection,
}: {
  sessionId: string;
  membershipId: string;
  onSection: (section: WorkspaceSection) => void;
}) {
  const compactBoard = useCompactBoard();
  const initialNav = readNavigation();
  const [assignments, setAssignments] = useState<AssignedShift[] | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [serverNow, setServerNow] = useState<string | undefined>(undefined);
  const [taskCount, setTaskCount] = useState<Record<string, number | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [siteFilter, setSiteFilter] = useState<SiteFilter>("CURRENT");
  const [selectedId, setSelectedId] = useState<string | null>(initialNav.siteId);
  const [tab, setTab] = useState<BoardTab>(initialNav.tab);
  const [detailsOpen, setDetailsOpen] = useState(initialNav.siteId !== null);
  const [showHistoryShifts, setShowHistoryShifts] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      requestAssignments(sessionId, membershipId),
      requestAttendanceHistory(sessionId, membershipId),
    ]).then(([listed, attendance]) => {
      if (cancelled) return;
      if ("error" in listed) {
        setError(listed.error === "session" ? "This session cannot show sites. Sign in again." : "Assigned sites could not be loaded. Try again.");
        setAssignments(null);
        return;
      }
      setError(null);
      setAssignments(listed.assignments);
      if (!("error" in attendance)) {
        setHistory(attendance.attendance);
        setServerNow(attendance.serverNow);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  useEffect(() => {
    function syncFromHistory() {
      const next = readNavigation();
      setSelectedId(next.siteId);
      if (next.siteId !== null) setTab(next.tab);
      setDetailsOpen(next.siteId !== null);
    }
    window.addEventListener("popstate", syncFromHistory);
    return () => window.removeEventListener("popstate", syncFromHistory);
  }, []);

  const sites = useMemo(() => groupSites(assignments ?? []), [assignments]);
  const openAttendance = (history ?? []).find((row) => row.attendanceStatus === "CHECKED_IN") ?? null;
  const needle = query.trim().toLowerCase();
  const visibleSites = sites.filter((site) => {
    const current = siteIsCurrent(site);
    if (siteFilter === "CURRENT" && !current) return false;
    if (siteFilter === "PREVIOUS" && current) return false;
    if (needle === "") return true;
    return `${site.siteName} ${site.addressLine1} ${site.suburb} ${site.state} ${site.postcode}`.toLowerCase().includes(needle);
  });
  const selected = compactBoard
    ? (detailsOpen ? sites.find((site) => site.id === selectedId) ?? null : null)
    : (sites.find((site) => site.id === selectedId) ?? visibleSites[0] ?? null);

  useEffect(() => {
    if (selected === null) return;
    let cancelled = false;
    void loadSiteTaskCount(sessionId, membershipId, selected.id).then((count) => {
      if (!cancelled) setTaskCount((current) => ({ ...current, [selected.id]: count }));
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, selected?.id]);

  function writeNavigation(siteId: string | null, nextTab: BoardTab, mode: "push" | "replace") {
    const url = new URL(window.location.href);
    if (siteId === null) {
      url.searchParams.delete("site");
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("site", siteId);
      if (nextTab === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", nextTab);
    }
    if (mode === "push") window.history.pushState({ cleanerSites: true }, "", url);
    else window.history.replaceState({ cleanerSites: true }, "", url);
  }

  function chooseSite(siteId: string) {
    const openingFromList = compactBoard && !detailsOpen;
    setSelectedId(siteId);
    setDetailsOpen(true);
    writeNavigation(siteId, tab, openingFromList ? "push" : "replace");
    if (openingFromList) window.scrollTo(0, 0);
  }

  function chooseTab(nextTab: BoardTab) {
    setTab(nextTab);
    const siteId = selectedId ?? selected?.id ?? null;
    if (siteId !== null) writeNavigation(siteId, nextTab, "replace");
  }

  function closeDetails() {
    setDetailsOpen(false);
    writeNavigation(null, tab, "replace");
  }

  function openOperation(section: WorkspaceSection, siteId: string, colleagueUserId?: string | null) {
    rememberCleanerSite(siteId);
    if (section === "messages") {
      if (colleagueUserId) rememberCleanerColleague(colleagueUserId);
      else forgetCleanerColleague();
    }
    onSection(section);
  }

  const selectedAttendance = selected !== null && openAttendance?.siteId === selected.id ? openAttendance : null;
  const countdown = useShiftCountdown({
    checkedInAt: selectedAttendance?.checkedInAt ?? new Date().toISOString(),
    expectedFinishAt: selectedAttendance?.expectedFinishAt ?? new Date().toISOString(),
    expectedDurationMinutes: selectedAttendance?.expectedDurationMinutes ?? 0,
    ...(serverNow === undefined ? {} : { serverNow }),
    active: selectedAttendance !== null,
  });

  return (
    <section className={`flex flex-col ${compactBoard && detailsOpen ? "-mt-2 gap-3" : "gap-5"}`} aria-busy={assignments === null && error === null}>
      {compactBoard && detailsOpen ? (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-[#009E60] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
          onClick={closeDetails}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          My sites
        </button>
      ) : (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">My sites</h1>
          <p className="text-sm text-slate-500">View your assigned sites, shifts and tasks.</p>
        </div>
      )}
      <PageNotificationHost />
      {error !== null ? (
        <AnnouncementBanner appearance="page" variant="error" title="Assigned sites could not be loaded" description={error} />
      ) : null}
      {assignments === null && error === null ? (
        <>
          <p role="status" className="sr-only">Loading assigned sites…</p>
          <OverviewSkeleton />
        </>
      ) : null}
      {assignments !== null ? (
        <div className="grid items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div ref={listRef} className={`flex flex-col gap-3 ${compactBoard ? "" : "rounded-2xl border border-slate-200 bg-white p-3"} ${compactBoard && detailsOpen ? "hidden" : ""}`}>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-1 basis-[12rem]">
                <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                <Input aria-label="Search sites" className="pl-9" placeholder="Search sites..." value={query} onChange={(event) => setQuery(event.target.value)} />
              </div>
              <label className="relative">
                <ListFilter aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
                <select
                  aria-label="Assigned site filter"
                  className="h-11 rounded-md border border-border bg-card py-0 pr-3 pl-9 text-sm text-foreground"
                  value={siteFilter}
                  onChange={(event) => setSiteFilter(event.target.value as SiteFilter)}
                >
                <option value="CURRENT">Current</option>
                <option value="PREVIOUS">Previous</option>
                  <option value="ALL">All</option>
                </select>
              </label>
            </div>
            {visibleSites.length === 0 ? (
              <p className="px-1 py-6 text-sm text-slate-500">{sites.length === 0 ? "No sites are assigned to you." : "No sites match that search."}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {visibleSites.map((site) => {
                  const current = (selected?.id ?? selectedId) === site.id;
                  const shiftCount = site.assignments.filter((item) => item.assignmentStatus !== "ENDED" && item.scheduleStatus !== "CANCELLED").length;
                  const next = nextEligibleShift(site.assignments, new Date());
                  const working = openAttendance?.siteId === site.id;
                  return (
                    <li key={site.id}>
                      <button
                        type="button"
                        className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${current ? "border-overview-mint-border bg-overview-mint" : "border-border bg-card hover:bg-secondary-hover"}`}
                        aria-current={current ? "true" : undefined}
                        onClick={() => chooseSite(site.id)}
                      >
                        <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg bg-overview-mint text-primary">
                          <Building2 aria-hidden="true" className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-slate-900">{site.siteName}</span>
                            {working ? <span className="rounded-full bg-[#D1FAE5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">Working</span> : null}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{[site.addressLine1, `${site.suburb} ${site.state} ${site.postcode}`].filter((part) => part.trim() !== "").join(", ")}</span>
                          <span className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                            <span>{shiftCount} {shiftCount === 1 ? "shift" : "shifts"}</span>
                            <span>{next === null ? "No upcoming shift" : `Next ${next.dateLabel} ${next.startLabel}`}</span>
                          </span>
                        </span>
                        <ChevronRight aria-hidden="true" className="mt-2 size-4 shrink-0 text-slate-400" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {selected === null ? null : (
            <div className={`flex flex-col ${compactBoard ? "gap-3" : "gap-4"} ${compactBoard ? "" : "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"} ${compactBoard && !detailsOpen ? "hidden" : ""}`}>
              <div className="rounded-2xl border border-overview-mint-border bg-overview-mint p-3 sm:p-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
                    <Building2 aria-hidden="true" className="size-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h2 className="min-w-0 break-words text-lg font-semibold text-foreground sm:text-xl">{selected.siteName}</h2>
                      <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-primary">
                        <CircleCheck aria-hidden="true" className="size-3.5" />
                        {siteIsCurrent(selected) ? "Assigned site" : "Previous site"}
                      </span>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                      <span className="inline-flex min-w-0 items-start gap-1 break-words">
                        <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        {fullAddress(selected)}
                      </span>
                      <span className="max-w-full truncate rounded-md bg-card px-2 py-0.5 font-mono text-xs text-foreground">Code: {selected.siteCode}</span>
                    </p>
                    {selectedAttendance !== null ? (
                      <p className="mt-2 text-sm font-medium text-primary">Working now · {countdown.label}</p>
                    ) : null}
                  </div>
                  <SiteHeaderArt />
                </div>
              </div>
              <div className="site-detail-tabs -mx-4 flex gap-1 overflow-x-auto border-b border-[#E2E8F0] bg-white px-2 py-1 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0" role="tablist" aria-label="Site sections">
                {TABS.map((item) => {
                  const Icon = item.icon;
                  const current = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={current}
                      className={`flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1.5 text-[11px] font-medium md:min-h-0 md:flex-none md:flex-row md:rounded-lg md:px-3 md:py-2 md:text-sm ${current ? "bg-[#009E60] font-semibold text-white" : "text-[#334155] hover:bg-slate-100"}`}
                      onClick={() => chooseTab(item.id)}
                    >
                      <Icon aria-hidden="true" className="size-5 md:hidden" />
                      <span className="md:hidden">{item.shortLabel}</span>
                      <span className="hidden md:inline">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              {tab === "overview" ? (
                <OverviewTab
                  site={selected}
                  taskCount={selected.id in taskCount ? taskCount[selected.id] : undefined}
                  onOpen={(section) => openOperation(section, selected.id, section === "messages" ? selected.supervisorUserId : null)}
                />
              ) : null}
              {tab === "shifts" ? (
                <ShiftsTab site={selected} showHistory={showHistoryShifts} onToggleHistory={() => setShowHistoryShifts((value) => !value)} />
              ) : null}
              {tab === "tasks" ? (
                <div className="flex flex-col gap-4">
                  <CleanerReports sessionId={sessionId} membershipId={membershipId} siteId={selected.id} />
                  <SubmitInspectionResponse sessionId={sessionId} membershipId={membershipId} siteId={selected.id} />
                </div>
              ) : null}
              {tab === "history" ? <AttendanceHistory sessionId={sessionId} membershipId={membershipId} siteId={selected.id} /> : null}
              {tab === "more" ? <MoreTab site={selected} onOpen={(section) => openOperation(section, selected.id, section === "messages" ? selected.supervisorUserId : null)} /> : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function OverviewTab({
  site,
  taskCount,
  onOpen,
}: {
  site: CleanerSite;
  taskCount: number | null | undefined;
  onOpen: (section: WorkspaceSection) => void;
}) {
  const next = nextEligibleShift(site.assignments, new Date());
  const supervisor = site.supervisorName ?? site.supervisorEmail ?? "Not assigned";
  const supervisorAssigned = site.supervisorUserId !== null || site.supervisorName !== null || site.supervisorEmail !== null;
  const taskValue = taskCount === undefined ? "Loading…" : taskCount === null ? "Unavailable" : `${taskCount} outstanding`;
  const fields = [
    { id: "name", icon: Building2, label: "Site name", value: site.siteName, className: "order-1 md:order-1 md:border-r" },
    { id: "address", icon: MapPin, label: "Address", value: fullAddress(site), className: "order-3 md:order-2" },
    { id: "code", icon: Hash, label: "Site code", value: site.siteCode, className: "order-2 md:order-3 md:border-r" },
    { id: "supervisor", icon: UserRound, label: "Supervisor", value: supervisor, className: "order-4 md:order-4" },
    ...(site.accessInstructions
      ? [{ id: "instructions", icon: MapPin, label: "Site instructions", value: site.accessInstructions, className: "order-5 md:col-span-2 md:order-5" }]
      : []),
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-4">
        <OverviewSummaryCard icon={CalendarDays} label="Next shift" value={next === null ? "No upcoming shift" : `${next.dateLabel}, ${next.startLabel}`} tone="mint" />
        <OverviewSummaryCard icon={Clock} label="Shift duration" value={next === null ? "No upcoming shift" : formatDurationMinutes(next.durationMinutes)} tone="blue" />
        <OverviewSummaryCard icon={UserRound} label="Supervisor" value={supervisor} tone="cream" />
        <OverviewSummaryCard icon={ClipboardCheck} label="Assigned tasks" value={taskValue} tone="lavender" />
      </div>
      <SiteInfoPanel fields={fields} />
      <SiteActionsPanel>
        <SiteActionButton icon={Navigation} label="Get directions" onClick={() => openDirections(site)} />
        <SiteActionButton
          icon={MessageSquare}
          label="Contact supervisor"
          disabled={!supervisorAssigned}
          detail={supervisorAssigned ? undefined : "No supervisor is assigned to this site."}
          onClick={() => onOpen("messages")}
        />
        <SiteActionButton icon={Package} label="Request supplies" onClick={() => onOpen("supplies")} />
        <SiteActionButton icon={Wrench} label="Report a fault" onClick={() => onOpen("equipment")} />
      </SiteActionsPanel>
    </div>
  );
}

function ShiftsTab({ site, showHistory, onToggleHistory }: { site: CleanerSite; showHistory: boolean; onToggleHistory: () => void }) {
  const current = site.assignments.filter((item) => shiftBucket(item) === "current" || shiftBucket(item) === "upcoming");
  const historical = site.assignments.filter((item) => shiftBucket(item) === "ended" || shiftBucket(item) === "paused");
  return (
    <div className="flex flex-col gap-3">
      {current.length === 0 ? <p className="text-sm text-slate-500">No current or upcoming shifts are assigned at this site.</p> : null}
      {current.map((assignment) => <ShiftCard key={assignment.id} assignment={assignment} />)}
      {historical.length > 0 ? (
        <button type="button" className="self-start text-sm font-semibold text-[#009E60]" onClick={onToggleHistory}>
          {showHistory ? "Hide previous shifts" : `Show previous shifts (${historical.length})`}
        </button>
      ) : null}
      {showHistory ? historical.map((assignment) => <ShiftCard key={assignment.id} assignment={assignment} />) : null}
    </div>
  );
}

function ShiftCard({ assignment }: { assignment: AssignedShift }) {
  const finish = finishLabel(assignment.plannedStartTime, assignment.expectedDurationMinutes);
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{assignment.shiftName}</h3>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{statusLabel(assignment)}</span>
      </div>
      <p className="mt-2 text-sm text-slate-600">{orderedDayLabels(assignment.days)}</p>
      <p className="mt-1 text-sm text-slate-600">
        {assignment.plannedStartTime ?? "Time not set"}
        {finish === null ? "" : ` – ${finish}`}
        {` · ${formatDurationMinutes(assignment.expectedDurationMinutes)}`}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Schedule {assignment.effectiveFrom}{assignment.effectiveTo === null ? "" : ` to ${assignment.effectiveTo}`}
        {` · Assigned from ${assignment.startDate}`}
        {assignment.endDate === null ? "" : ` to ${assignment.endDate}`}
      </p>
    </article>
  );
}

function MoreTab({ site, onOpen }: { site: CleanerSite; onOpen: (section: WorkspaceSection) => void }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">More site actions</h3>
      <div className="mt-2 flex flex-col">
        <ActionRow icon={Package} label="Request supplies" onClick={() => onOpen("supplies")} />
        <ActionRow icon={Wrench} label="Report equipment faults" onClick={() => onOpen("equipment")} />
        <ActionRow
          icon={MessageSquare}
          label="Contact supervisor"
          disabled={site.supervisorUserId === null && site.supervisorName === null && site.supervisorEmail === null}
          onClick={() => onOpen("messages")}
        />
        <ActionRow icon={MessageSquare} label="View messages" onClick={() => onOpen("messages")} />
        <ActionRow icon={Navigation} label="Get directions" onClick={() => openDirections(site)} />
      </div>
    </section>
  );
}

function ActionRow({ icon: Icon, label, disabled, onClick }: { icon: typeof Navigation; label: string; disabled?: boolean | undefined; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} className="flex min-h-12 items-center gap-3 border-b border-slate-100 py-2 text-left last:border-b-0 disabled:cursor-not-allowed disabled:opacity-60" onClick={onClick}>
      <Icon aria-hidden="true" className="size-4 text-[#009E60]" />
      <span className="flex-1 text-sm font-medium text-slate-900">{label}</span>
      <ChevronRight aria-hidden="true" className="size-4 text-slate-400" />
    </button>
  );
}

function groupSites(assignments: AssignedShift[]): CleanerSite[] {
  const sites = new Map<string, CleanerSite>();
  for (const assignment of assignments) {
    const existing = sites.get(assignment.siteId);
    if (existing) {
      existing.assignments.push(assignment);
      continue;
    }
    sites.set(assignment.siteId, {
      id: assignment.siteId,
      siteName: assignment.siteName,
      siteCode: assignment.siteCode,
      timezone: assignment.timezone,
      siteStatus: assignment.siteStatus,
      addressLine1: assignment.addressLine1,
      addressLine2: assignment.addressLine2,
      suburb: assignment.suburb,
      state: assignment.state,
      postcode: assignment.postcode,
      country: assignment.country,
      accessInstructions: assignment.accessInstructions,
      supervisorUserId: assignment.supervisorUserId,
      supervisorName: assignment.supervisorName,
      supervisorEmail: assignment.supervisorEmail,
      supervisorPhone: assignment.supervisorPhone,
      assignments: [assignment],
    });
  }
  return [...sites.values()].sort((left, right) => left.siteName.localeCompare(right.siteName));
}

function siteIsCurrent(site: CleanerSite): boolean {
  return site.assignments.some((item) => item.assignmentStatus !== "ENDED" && item.scheduleStatus !== "CANCELLED");
}

function shiftBucket(assignment: AssignedShift): "current" | "upcoming" | "ended" | "paused" {
  if (assignment.assignmentStatus === "ENDED" || assignment.scheduleStatus === "CANCELLED") return "ended";
  if (assignment.assignmentStatus === "PAUSED" || assignment.scheduleStatus === "PAUSED") return "paused";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: assignment.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (assignment.startDate > today || assignment.effectiveFrom > today) return "upcoming";
  return "current";
}

function statusLabel(assignment: AssignedShift): string {
  const bucket = shiftBucket(assignment);
  if (bucket === "ended") return assignment.scheduleStatus === "CANCELLED" ? "Cancelled" : "Ended";
  if (bucket === "paused") return "Paused";
  if (bucket === "upcoming") return "Upcoming";
  return "Current";
}

function fullAddress(site: CleanerSite): string {
  return [site.addressLine1, site.addressLine2, `${site.suburb} ${site.state} ${site.postcode}`, site.country].filter((part) => part && part.trim() !== "").join(", ");
}

function finishLabel(start: string | null, durationMinutes: number): string | null {
  if (start === null) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(start);
  if (match === null) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + durationMinutes;
  const wrapped = total % (24 * 60);
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  const clock = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return total >= 24 * 60 ? `${clock} next day` : clock;
}

function openDirections(site: CleanerSite) {
  window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress(site))}`, "_blank", "noopener,noreferrer");
}

function readNavigation(): { siteId: string | null; tab: BoardTab } {
  const params = new URLSearchParams(window.location.search);
  const siteId = params.get("site")?.trim() ?? "";
  const tab = params.get("tab");
  return {
    siteId: siteId === "" ? null : siteId,
    tab: TAB_IDS.includes(tab as BoardTab) ? (tab as BoardTab) : "overview",
  };
}

function useCompactBoard(): boolean {
  const [compact, setCompact] = useState(() => !window.matchMedia("(min-width: 1280px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const apply = () => setCompact(!query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return compact;
}

async function requestAssignments(
  sessionId: string,
  membershipId: string,
): Promise<{ assignments: AssignedShift[] } | { error: "session" | "closed" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; assignments?: unknown; error?: unknown };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.assignments)) {
    return { assignments: body.assignments.flatMap((item) => {
      const assignment = readAssignment(item);
      return assignment === null ? [] : [assignment];
    }) };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") return { error: "closed" };
  return { error: "unavailable" };
}

function readAssignment(value: unknown): AssignedShift | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const days = Array.isArray(record.days) ? record.days.filter((day): day is DayOfWeek => typeof day === "string") : null;
  if (
    typeof record.id !== "string" ||
    typeof record.siteId !== "string" ||
    typeof record.siteName !== "string" ||
    typeof record.siteCode !== "string" ||
    typeof record.timezone !== "string" ||
    typeof record.shiftName !== "string" ||
    days === null ||
    typeof record.expectedDurationMinutes !== "number" ||
    typeof record.effectiveFrom !== "string" ||
    typeof record.startDate !== "string"
  ) {
    return null;
  }
  return {
    id: record.id,
    siteId: record.siteId,
    siteName: record.siteName,
    siteCode: record.siteCode,
    timezone: record.timezone,
    siteStatus: record.siteStatus === "DRAFT" || record.siteStatus === "INACTIVE" ? record.siteStatus : "ACTIVE",
    addressLine1: typeof record.addressLine1 === "string" ? record.addressLine1 : "",
    addressLine2: typeof record.addressLine2 === "string" ? record.addressLine2 : null,
    suburb: typeof record.suburb === "string" ? record.suburb : "",
    state: typeof record.state === "string" ? record.state : "",
    postcode: typeof record.postcode === "string" ? record.postcode : "",
    country: typeof record.country === "string" ? record.country : "",
    accessInstructions: typeof record.accessInstructions === "string" ? record.accessInstructions : null,
    supervisorUserId: typeof record.supervisorUserId === "string" ? record.supervisorUserId : null,
    supervisorName: typeof record.supervisorName === "string" ? record.supervisorName : null,
    supervisorEmail: typeof record.supervisorEmail === "string" ? record.supervisorEmail : null,
    supervisorPhone: typeof record.supervisorPhone === "string" ? record.supervisorPhone : null,
    shiftName: record.shiftName,
    days,
    plannedStartTime: typeof record.plannedStartTime === "string" ? record.plannedStartTime : null,
    expectedDurationMinutes: record.expectedDurationMinutes,
    effectiveFrom: record.effectiveFrom,
    effectiveTo: typeof record.effectiveTo === "string" ? record.effectiveTo : null,
    scheduleStatus: record.scheduleStatus === "PAUSED" || record.scheduleStatus === "CANCELLED" ? record.scheduleStatus : "ACTIVE",
    startDate: record.startDate,
    endDate: typeof record.endDate === "string" ? record.endDate : null,
    assignmentStatus: record.assignmentStatus === "PAUSED" || record.assignmentStatus === "ENDED" ? record.assignmentStatus : "ACTIVE",
  };
}

async function loadSiteTaskCount(sessionId: string, membershipId: string, siteId: string): Promise<number | null> {
  try {
    const [reportsResponse, inspectionsResponse] = await Promise.all([
      fetch(`${shell.apiBaseUrl}/reports/assigned`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, membershipId }),
      }),
      fetch(`${shell.apiBaseUrl}/inspections/assigned`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, membershipId }),
      }),
    ]);
    if (!reportsResponse.ok || !inspectionsResponse.ok) return null;
    const reports = (await reportsResponse.json()) as { reports?: Array<{ siteId?: string; status?: string }> };
    const inspections = (await inspectionsResponse.json()) as { items?: Array<{ siteId?: string }> };
    const reportCount = (reports.reports ?? []).filter((report) => report.siteId === siteId && report.status !== "RESOLVED" && report.status !== "DISMISSED_INVALID").length;
    const inspectionCount = (inspections.items ?? []).filter((item) => item.siteId === siteId).length;
    return reportCount + inspectionCount;
  } catch {
    return null;
  }
}
