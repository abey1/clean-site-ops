import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  ClipboardCheck,
  Clock,
  Ellipsis,
  Filter,
  House,
  MapPin,
  MessageSquare,
  Search,
  UserPlus,
  Users,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { PageNotificationHost } from "../shell/page-notification";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";
import { EquipmentFaults } from "../equipment/EquipmentFaults";
import { InspectionHistory } from "../inspections/InspectionHistory";
import { ReviewInspectionResponse } from "../inspections/ReviewInspectionResponse";
import { PublicReportList } from "../public-report/PublicReportList";
import { AssignCleaner } from "../sites/AssignCleaner";
import { AttendanceReview } from "../sites/AttendanceReview";
import { AssignmentList, type SiteShift } from "../sites/ShiftAssignmentCard";
import {
  CleanerAvatar,
  endTime,
  formatAustralianDate,
  orderedDayLabels,
} from "../sites/shift-display";
import { SupplyRequests } from "../supplies/SupplyRequests";
import { requestEmployees, type Employee } from "./EmployeeList";
import { InviteCleaner } from "./InviteCleaner";

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type BoardTab = "overview" | "assignments" | "attendance" | "quality" | "more";
type MoreSection = "reports" | "supplies" | "faults";
type AssignmentFilter = "CURRENT" | "FUTURE" | "PAUSED" | "ENDED" | "HISTORICAL";
type SiteRow = {
  id: string;
  siteName: string;
  siteCode: string;
  status: "DRAFT" | "ACTIVE" | "INACTIVE";
  timezone: string;
};
type AttendanceRow = {
  id: string;
  siteName: string;
  cleanerUserId?: string;
  shiftName?: string | null;
  checkedInAt: string;
  checkedOutAt: string | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};
type InspectionItem = {
  outcome: string;
  status: string;
  responsibleCleanerId?: string | null;
};
type InspectionRecord = { items: InspectionItem[] };

const TABS: Array<{ id: BoardTab; label: string; shortLabel: string; icon: typeof House }> = [
  { id: "overview", label: "Overview", shortLabel: "Overview", icon: House },
  { id: "assignments", label: "Assignments", shortLabel: "Assign", icon: Calendar },
  { id: "attendance", label: "Attendance", shortLabel: "Attendance", icon: Clock },
  { id: "quality", label: "Quality", shortLabel: "Quality", icon: ClipboardCheck },
  { id: "more", label: "More", shortLabel: "More", icon: Ellipsis },
];
const TAB_IDS = TABS.map((item) => item.id);
const INVITE_EMAIL_ID = "cleaner-invite-email";

export function SupervisorCleanersPage({
  sessionId,
  membershipId,
  disabled = false,
  refreshKey = 0,
  onOpenMessages,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  refreshKey?: number;
  onOpenMessages?: () => void;
}) {
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [error, setError] = useState<"session" | "closed" | "unavailable" | null>(null);
  const [sites, setSites] = useState<SiteRow[] | null>(null);
  const [shifts, setShifts] = useState<SiteShift[] | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[] | null>(null);
  const [inspections, setInspections] = useState<InspectionRecord[] | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [reloadKey, setReloadKey] = useState(0);
  const [shiftKey, setShiftKey] = useState(0);
  const initialNav = readCleanerNavigation();
  const [selectedId, setSelectedId] = useState<string | null>(initialNav.cleanerId);
  const [tab, setTab] = useState<BoardTab>(initialNav.tab);
  const [detailsOpen, setDetailsOpen] = useState(initialNav.cleanerId !== null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [moreSection, setMoreSection] = useState<MoreSection | null>(null);
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>("CURRENT");
  const [assignOpen, setAssignOpen] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const compactBoard = useCompactBoard();
  const listRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const pageScroll = useRef(0);
  const detailsFromList = useRef(false);
  const wasDesktop = useRef(!compactBoard);

  useEffect(() => {
    let cancelled = false;
    setEmployees(null);
    setError(null);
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
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    void requestSites(sessionId, membershipId).then((result) => {
      if (!cancelled) setSites("error" in result ? [] : result.sites);
    });
    void requestShifts(sessionId, membershipId).then((result) => {
      if (!cancelled) setShifts("error" in result ? [] : result.shifts);
    });
    void requestAttendance(sessionId, membershipId).then((rows) => {
      if (!cancelled) setAttendance(rows);
    });
    void requestInspections(sessionId, membershipId).then((rows) => {
      if (!cancelled) setInspections(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey, reloadKey, shiftKey]);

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

  const selected = compactBoard
    ? detailsOpen
      ? (cleaners.find((cleaner) => cleaner.membershipId === selectedId) ?? null)
      : null
    : (cleaners.find((cleaner) => cleaner.membershipId === selectedId) ?? visible[0] ?? null);

  const errorMessage =
    error === "session"
      ? "This session cannot show cleaners. Sign in again."
      : error === "closed"
        ? "This business cannot show cleaners right now."
        : error === "unavailable"
          ? "Cleaners could not be loaded. Try again."
          : null;

  function writeNavigation(cleanerId: string | null, nextTab: BoardTab, mode: "push" | "replace") {
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    if (cleanerId === null) {
      url.searchParams.delete("cleaner");
      url.searchParams.delete("cleanerTab");
    } else {
      url.searchParams.set("cleaner", cleanerId);
      if (nextTab === "overview") url.searchParams.delete("cleanerTab");
      else url.searchParams.set("cleanerTab", nextTab);
    }
    const state = { cleanerBoard: true, cleanerId, tab: nextTab };
    if (mode === "push") window.history.pushState(state, "", url);
    else window.history.replaceState(state, "", url);
  }

  function chooseCleaner(cleanerId: string, nextTab: BoardTab = "overview") {
    if (listRef.current) listScroll.current = listRef.current.scrollTop;
    pageScroll.current = window.scrollY;
    const openingFromList = compactBoard && !detailsOpen;
    setSelectedId(cleanerId);
    setTab(nextTab);
    setDetailsOpen(true);
    setMoreSection(null);
    setAssignOpen(false);
    setMessageError(null);
    if (openingFromList) detailsFromList.current = true;
    writeNavigation(cleanerId, nextTab, openingFromList ? "push" : "replace");
    if (openingFromList) window.scrollTo(0, 0);
  }

  function chooseTab(nextTab: BoardTab) {
    setTab(nextTab);
    setMoreSection(null);
    const cleanerId = selectedId ?? selected?.membershipId ?? null;
    if (cleanerId !== null) writeNavigation(cleanerId, nextTab, "replace");
  }

  function closeDetails() {
    setDetailsOpen(false);
    if (detailsFromList.current) {
      detailsFromList.current = false;
      window.history.back();
    } else {
      writeNavigation(null, "overview", "replace");
    }
    window.requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listScroll.current;
      window.scrollTo(0, pageScroll.current);
    });
  }

  function focusInvite() {
    setInviteOpen(true);
    window.requestAnimationFrame(() => {
      const input = document.getElementById(INVITE_EMAIL_ID);
      if (input instanceof HTMLInputElement) input.focus();
    });
  }

  async function messageCleaner(cleaner: Employee) {
    if (cleaner.userId === "") {
      setMessageError("This cleaner cannot be messaged until their account is identified.");
      return;
    }
    setMessageError(null);
    const opened = await openDirectConversation(sessionId, membershipId, cleaner.userId);
    if (opened !== "opened") {
      setMessageError("The conversation could not be opened.");
      return;
    }
    window.dispatchEvent(new Event("conversation-opened"));
    onOpenMessages?.();
  }

  useEffect(() => {
    if (!compactBoard) {
      wasDesktop.current = true;
      return;
    }
    if (wasDesktop.current) {
      const id = selectedId ?? cleaners[0]?.membershipId ?? null;
      if (id !== null) {
        setSelectedId(id);
        setDetailsOpen(true);
        writeNavigation(id, tab, "replace");
      }
    }
    wasDesktop.current = false;
  }, [compactBoard, selectedId, cleaners, tab]);

  const selectedShifts = selected === null || shifts === null ? [] : shiftsForCleaner(shifts, selected.userId, selected.email);
  const currentAssignments = selectedShifts.flatMap((shift) =>
    shift.assignments
      .filter((assignment) => isCurrentAssignment(assignment, selected))
      .map((assignment) => ({ shift, assignment })),
  );
  const assignedSiteCount = new Set(currentAssignments.map((row) => row.shift.siteId)).size;
  const activeShiftCount = currentAssignments.filter(
    (row) => row.shift.status !== "CANCELLED" && row.assignment.assignmentStatus !== "ENDED",
  ).length;
  const currentAttendance =
    selected === null || attendance === null
      ? null
      : attendance.find((row) => row.cleanerUserId === selected.userId && row.attendanceStatus === "CHECKED_IN") ?? null;
  const outstandingIssues =
    selected === null || inspections === null
      ? null
      : inspections.reduce(
          (count, inspection) =>
            count +
            inspection.items.filter(
              (item) =>
                item.responsibleCleanerId === selected.userId &&
                item.outcome === "NEEDS_ATTENTION" &&
                item.status !== "APPROVED",
            ).length,
          0,
        );

  return (
    <section className="flex flex-col gap-4">
      {compactBoard && detailsOpen ? null : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Cleaners</h1>
            <p className="text-sm text-[#64748B]">People in this business.</p>
          </div>
          <button
            type="button"
            disabled={disabled}
            aria-label="Invite cleaner"
            className="inline-flex h-11 min-h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-4 text-sm font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4]"
            onClick={focusInvite}
          >
            <UserPlus aria-hidden="true" className="size-4" />
            <span className="hidden min-[480px]:inline">Invite cleaner</span>
            <span className="min-[480px]:hidden">Invite</span>
          </button>
        </div>
      )}
      {compactBoard && detailsOpen ? null : <PageNotificationHost />}

      {inviteOpen ? (
        <InviteCleaner
          sessionId={sessionId}
          membershipId={membershipId}
          disabled={disabled}
          refreshKey={refreshKey}
          appearance="page"
          emailFieldId={INVITE_EMAIL_ID}
          onClose={() => setInviteOpen(false)}
        />
      ) : null}

      {employees === null && error === null ? (
        <p role="status" className="text-sm text-slate-500">Loading cleaners…</p>
      ) : null}
      {errorMessage !== null ? (
        <AnnouncementBanner
          variant="error"
          title="Cleaners could not be loaded"
          description={errorMessage}
          action={{ label: "Try again", tone: "neutral", onClick: () => setReloadKey((value) => value + 1) }}
        />
      ) : null}

      {employees !== null && cleaners.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
          <Users aria-hidden="true" className="mx-auto size-8 text-[#009E60]" />
          <h2 className="mt-3 text-base font-semibold text-[#0F172A]">No cleaners yet</h2>
          <p className="mt-1 text-sm text-[#64748B]">Invite a cleaner to get started. A supervisor sees cleaners assigned to their sites.</p>
          <button
            type="button"
            disabled={disabled}
            className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-4 text-sm font-semibold text-white"
            onClick={focusInvite}
          >
            <UserPlus aria-hidden="true" className="size-4" />
            Invite cleaner
          </button>
        </div>
      ) : null}

      {employees !== null && cleaners.length > 0 ? (
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div
            ref={listRef}
            className={`flex min-w-0 flex-col gap-3 ${compactBoard ? "" : "rounded-2xl border border-slate-200 bg-white p-3"} ${compactBoard && detailsOpen ? "hidden" : ""}`}
          >
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-1 basis-[12rem]">
                <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                <Input
                  aria-label="Search cleaners"
                  className="h-11 pl-9"
                  placeholder="Search cleaners by name or email..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <label className="relative">
                <Filter aria-hidden="true" className="pointer-events-none absolute top-3 left-2 size-4 text-slate-400" />
                <select
                  aria-label="Cleaner status"
                  className="h-11 rounded-md border border-slate-200 bg-white py-0 pr-7 pl-7 text-sm text-slate-700"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                >
                  <option value="ALL">All statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </label>
            </div>
            <p className="px-1 text-sm font-semibold text-[#0F172A]">
              {visible.length} {visible.length === 1 ? "Cleaner" : "Cleaners"}
            </p>
            {visible.length === 0 ? (
              <p className="px-1 py-6 text-sm text-slate-500">
                {needle !== ""
                  ? "No cleaners match your search."
                  : "No cleaners match the selected filter."}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {visible.map((cleaner) => {
                  const current = (selected?.membershipId ?? selectedId) === cleaner.membershipId;
                  const title = cleanerTitle(cleaner);
                  const siteCount = shifts === null ? null : assignedSitesFor(shifts, cleaner).size;
                  return (
                    <li key={cleaner.membershipId}>
                      <button
                        type="button"
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${
                          current ? "border-[#A7F3D0] bg-[#ECFDF5]" : "border-[#E2E8F0] bg-white hover:bg-slate-50"
                        }`}
                        aria-current={current ? "true" : undefined}
                        onClick={() => chooseCleaner(cleaner.membershipId)}
                      >
                        <CleanerAvatar name={cleaner.name} email={cleaner.email} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-slate-900">{title}</span>
                            <StatusPill inactive={cleaner.deactivated} />
                          </span>
                          {title.toLowerCase() !== cleaner.email.trim().toLowerCase() ? (
                            <span className="mt-0.5 block truncate text-xs text-slate-500">{cleaner.email}</span>
                          ) : null}
                          <span className="mt-1 block text-xs text-slate-500">
                            Cleaner
                            {siteCount === null ? "" : ` · ${siteCount} ${siteCount === 1 ? "site" : "sites"}`}
                          </span>
                        </span>
                        {compactBoard ? <ChevronRight aria-hidden="true" className="mt-2 size-4 shrink-0 text-slate-400" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selected === null ? (
            compactBoard ? null : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm text-slate-500">Select a cleaner to view their details.</p>
              </div>
            )
          ) : (
            <div className={`flex min-w-0 max-w-full flex-col ${compactBoard ? "gap-3" : "gap-4"} ${compactBoard ? "" : "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"} ${compactBoard && !detailsOpen ? "hidden" : ""}`}>
              {compactBoard ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-[#009E60] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
                  onClick={closeDetails}
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  Back to cleaners
                </button>
              ) : null}
              {compactBoard ? <PageNotificationHost /> : null}
              <div className={compactBoard ? `rounded-[12px] border p-3 ${selected.deactivated ? "border-[#FECACA] bg-[#FEF2F2]" : "border-[#A7F3D0] bg-[#ECFDF5]"}` : ""}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <CleanerAvatar name={selected.name} email={selected.email} size={compactBoard ? 44 : 48} />
                    <div className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h2 className="min-w-0 break-words text-xl font-semibold text-[#0F172A]">{cleanerTitle(selected)}</h2>
                        <StatusPill inactive={selected.deactivated} />
                      </div>
                      <p className="mt-1 text-sm text-[#64748B]">Cleaner</p>
                      {cleanerTitle(selected).toLowerCase() !== selected.email.trim().toLowerCase() ? (
                        <p className="mt-0.5 break-all text-sm text-[#64748B]">{selected.email}</p>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Message cleaner"
                    className="inline-flex size-11 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
                    onClick={() => void messageCleaner(selected)}
                  >
                    <MessageSquare aria-hidden="true" className="size-5" />
                  </button>
                </div>
              </div>
              {messageError !== null ? (
                <AnnouncementBanner variant="error" title="Message could not be opened" description={messageError} />
              ) : null}
              <div
                className="sticky top-14 z-10 -mx-4 flex gap-1 overflow-x-auto border-b border-[#E2E8F0] bg-white px-2 py-1 md:static md:mx-0 md:overflow-x-auto md:border-0 md:bg-transparent md:px-0 md:py-0"
                role="tablist"
                aria-label="Cleaner sections"
              >
                {TABS.map((item) => {
                  const Icon = item.icon;
                  const current = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={current}
                      className={`flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1.5 text-[11px] font-medium md:min-h-0 md:flex-none md:flex-row md:rounded-lg md:px-3 md:py-2 md:text-sm ${
                        current ? "bg-[#009E60] font-semibold text-white" : "text-[#334155] hover:bg-slate-100"
                      }`}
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
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-2 xl:grid-cols-4 xl:gap-3">
                    <SummaryCard
                      icon={MapPin}
                      label={shifts === null ? "Assigned sites" : `${assignedSiteCount} assigned ${assignedSiteCount === 1 ? "site" : "sites"}`}
                      detail="Currently assigned"
                      onClick={() => chooseTab("assignments")}
                    />
                    <SummaryCard
                      icon={Calendar}
                      label={shifts === null ? "Active shifts" : `${activeShiftCount} active ${activeShiftCount === 1 ? "shift" : "shifts"}`}
                      detail="Running schedules"
                      onClick={() => chooseTab("assignments")}
                    />
                    <SummaryCard
                      icon={Clock}
                      label={
                        attendance === null
                          ? "Current attendance"
                          : currentAttendance === null
                            ? "Not checked in"
                            : "Checked in"
                      }
                      detail={currentAttendance === null ? "Current attendance" : currentAttendance.siteName}
                      onClick={() => chooseTab("attendance")}
                    />
                    <SummaryCard
                      icon={ClipboardCheck}
                      label={outstandingIssues === null ? "Outstanding issues" : `${outstandingIssues} outstanding ${outstandingIssues === 1 ? "issue" : "issues"}`}
                      detail="Inspection / quality"
                      onClick={() => chooseTab("quality")}
                    />
                  </div>
                  <div className="grid gap-4 lg:grid-cols-2">
                    <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
                      <h3 className="text-sm font-semibold text-[#0F172A]">Profile details</h3>
                      <dl className="mt-3 flex flex-col gap-2 text-sm text-slate-600">
                        <Detail label="Full name" value={selected.name.trim() === "" ? "—" : selected.name} />
                        <Detail label="Email" value={selected.email} />
                        <Detail label="Phone" value={selected.phone || "—"} />
                        <Detail label="Role" value="Cleaner" />
                        <Detail label="Status" value={selected.deactivated ? "Inactive" : "Active"} />
                        <Detail label="Employee number" value={selected.profile?.employeeNumber || "—"} />
                        <Detail label="Start date" value={selected.profile?.startDate ? formatAustralianDate(selected.profile.startDate) : "—"} />
                        <Detail label="End date" value={selected.profile?.endDate ? formatAustralianDate(selected.profile.endDate) : "—"} />
                      </dl>
                    </section>
                    <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#0F172A]">Assignments</h3>
                        <button type="button" className="min-h-11 text-sm font-medium text-[#009E60]" onClick={() => chooseTab("assignments")}>
                          View all
                        </button>
                      </div>
                      {shifts === null ? (
                        <p role="status" className="mt-3 text-sm text-slate-500">Loading assignments…</p>
                      ) : currentAssignments.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">This cleaner has no current assignments.</p>
                      ) : (
                        <ul className="mt-3 flex flex-col gap-2">
                          {currentAssignments.map(({ shift, assignment }) => {
                            const site = sites?.find((item) => item.id === shift.siteId);
                            const days = orderedDayLabels(shift.days);
                            const finish = shift.plannedStartTime === null ? null : endTime(shift.plannedStartTime, shift.expectedDurationMinutes);
                            return (
                              <li key={assignment.id}>
                                <button
                                  type="button"
                                  className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-left hover:bg-slate-50"
                                  onClick={() => chooseTab("assignments")}
                                >
                                  <span className="block text-sm font-medium text-[#0F172A]">{site?.siteName ?? "Assigned site"}</span>
                                  <span className="mt-0.5 block text-xs text-[#64748B]">
                                    {shift.shiftName} · {days || "—"} · {shift.plannedStartTime ?? "—"}
                                    {finish === null ? "" : ` – ${finish}`}
                                    {assignment.assignmentStatus === "PAUSED" ? " · Paused" : ""}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <QuickAction
                      icon={UserPlus}
                      label="Assign to shift"
                      detail="Create or update assignment"
                      onClick={() => {
                        chooseTab("assignments");
                        setAssignOpen(true);
                      }}
                    />
                    <QuickAction
                      icon={MessageSquare}
                      label="Message cleaner"
                      detail="Send a direct message"
                      onClick={() => void messageCleaner(selected)}
                    />
                  </div>
                </div>
              ) : null}

              {tab === "assignments" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm text-[#0F172A]">
                      Show
                      <select
                        aria-label="Assignment filter"
                        className="h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm"
                        value={assignmentFilter}
                        onChange={(event) => setAssignmentFilter(event.target.value as AssignmentFilter)}
                      >
                        <option value="CURRENT">Current assignments</option>
                        <option value="FUTURE">Future assignments</option>
                        <option value="PAUSED">Paused assignments</option>
                        <option value="ENDED">Ended assignments</option>
                        <option value="HISTORICAL">Historical assignments</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={disabled || selected.deactivated}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-4 text-sm font-semibold text-white disabled:bg-[#86DDB4]"
                      onClick={() => setAssignOpen((open) => !open)}
                    >
                      <UserPlus aria-hidden="true" className="size-4" />
                      Assign to shift
                    </button>
                  </div>
                  {selected.deactivated ? (
                    <AnnouncementBanner
                      variant="warning"
                      title="This cleaner is inactive"
                      description="Assignments cannot be created while this membership is inactive."
                    />
                  ) : null}
                  {assignOpen && !selected.deactivated ? (
                    <AssignToShiftForm
                      sessionId={sessionId}
                      membershipId={membershipId}
                      cleaner={selected}
                      sites={sites ?? []}
                      shifts={shifts ?? []}
                      onAssigned={() => {
                        setShiftKey((value) => value + 1);
                        setAssignOpen(false);
                      }}
                    />
                  ) : null}
                  {shifts === null || sites === null ? (
                    <p role="status" className="text-sm text-slate-500">Loading assignments…</p>
                  ) : (
                    <CleanerAssignmentGroups
                      sessionId={sessionId}
                      membershipId={membershipId}
                      cleaner={selected}
                      sites={sites}
                      shifts={shifts}
                      filter={assignmentFilter}
                      onChanged={() => setShiftKey((value) => value + 1)}
                    />
                  )}
                </div>
              ) : null}

              {tab === "attendance" ? (
                <AttendanceReview sessionId={sessionId} membershipId={membershipId} cleanerUserId={selected.userId} detailed />
              ) : null}

              {tab === "quality" ? (
                <div className="flex flex-col gap-4">
                  <ReviewInspectionResponse sessionId={sessionId} membershipId={membershipId} cleanerUserId={selected.userId} />
                  <InspectionHistory sessionId={sessionId} membershipId={membershipId} cleanerUserId={selected.userId} />
                </div>
              ) : null}

              {tab === "more" ? (
                <div className="flex flex-col gap-4">
                  {moreSection === null ? (
                    <div className="grid grid-cols-2 gap-2">
                      <QuickAction icon={ClipboardCheck} label="Cleaning reports" detail="Assigned reports" onClick={() => setMoreSection("reports")} />
                      <QuickAction icon={Users} label="Supply requests" detail="Requests from this cleaner" onClick={() => setMoreSection("supplies")} />
                      <QuickAction icon={Clock} label="Equipment faults" detail="Faults reported by this cleaner" onClick={() => setMoreSection("faults")} />
                    </div>
                  ) : (
                    <>
                      <button type="button" className="self-start text-sm font-medium text-[#009E60]" onClick={() => setMoreSection(null)}>
                        Back to more
                      </button>
                      {moreSection === "reports" ? (
                        <PublicReportList sessionId={sessionId} membershipId={membershipId} role="Supervisor" assignedCleanerId={selected.userId} />
                      ) : null}
                      {moreSection === "supplies" ? (
                        <SupplyRequests sessionId={sessionId} membershipId={membershipId} requestedByUserId={selected.userId} />
                      ) : null}
                      {moreSection === "faults" ? (
                        <EquipmentFaults sessionId={sessionId} membershipId={membershipId} reportedByUserId={selected.userId} />
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function CleanerAssignmentGroups({
  sessionId,
  membershipId,
  cleaner,
  sites,
  shifts,
  filter,
  onChanged,
}: {
  sessionId: string;
  membershipId: string;
  cleaner: Employee;
  sites: SiteRow[];
  shifts: SiteShift[];
  filter: AssignmentFilter;
  onChanged: () => void;
}) {
  const today = todayIso();
  const matching = shifts
    .map((shift) => ({
      ...shift,
      assignments: shift.assignments.filter((assignment) => {
        if (assignment.cleanerUserId !== cleaner.userId && assignment.cleanerEmail.trim().toLowerCase() !== cleaner.email.trim().toLowerCase()) {
          return false;
        }
        if (filter === "CURRENT") return isOpenAssignment(assignment, today);
        if (filter === "FUTURE") return assignment.assignmentStatus !== "ENDED" && assignment.startDate > today;
        if (filter === "PAUSED") return assignment.assignmentStatus === "PAUSED";
        if (filter === "ENDED") return assignment.assignmentStatus === "ENDED";
        return assignment.assignmentStatus === "ENDED" || (assignment.endDate !== null && assignment.endDate < today);
      }),
    }))
    .filter((shift) => shift.assignments.length > 0);
  const siteIds = [...new Set(matching.map((shift) => shift.siteId))];
  if (siteIds.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        {filter === "CURRENT" ? "This cleaner has no current assignments." : "No assignments match this filter."}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {siteIds.map((siteId) => {
        const site = sites.find((item) => item.id === siteId);
        return (
          <AssignmentList
            key={siteId}
            shifts={matching.filter((shift) => shift.siteId === siteId)}
            sessionId={sessionId}
            membershipId={membershipId}
            siteId={siteId}
            cleaners={[{ userId: cleaner.userId, name: cleanerTitle(cleaner), email: cleaner.email }]}
            siteInactive={site?.status === "INACTIVE"}
            canActivate
            onChanged={onChanged}
            onSiteReactivated={() => onChanged()}
            focusCleanerUserId={cleaner.userId}
            siteName={site === undefined ? "Assigned site" : `${site.siteName} · ${site.siteCode}`}
            hideShiftCancel
            showEnded={filter === "ENDED" || filter === "HISTORICAL"}
          />
        );
      })}
    </div>
  );
}

function AssignToShiftForm({
  sessionId,
  membershipId,
  cleaner,
  sites,
  shifts,
  onAssigned,
}: {
  sessionId: string;
  membershipId: string;
  cleaner: Employee;
  sites: SiteRow[];
  shifts: SiteShift[];
  onAssigned: () => void;
}) {
  const activeSites = sites.filter((site) => site.status === "ACTIVE");
  const [siteId, setSiteId] = useState(activeSites[0]?.id ?? "");
  const siteShifts = shifts.filter((shift) => shift.siteId === siteId && shift.status !== "CANCELLED");
  const [scheduleId, setScheduleId] = useState(siteShifts[0]?.id ?? "");
  const selectedShift = siteShifts.find((shift) => shift.id === scheduleId) ?? siteShifts[0] ?? null;

  useEffect(() => {
    if (siteShifts.some((shift) => shift.id === scheduleId)) return;
    setScheduleId(siteShifts[0]?.id ?? "");
  }, [siteId, scheduleId, siteShifts]);

  if (activeSites.length === 0) {
    return <p className="text-sm text-slate-500">No active site is available for a new assignment.</p>;
  }

  return (
    <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
      <h3 className="text-sm font-semibold text-[#0F172A]">Assign to shift</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
          Site
          <select
            aria-label="Assignment site"
            className="h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3"
            value={siteId}
            onChange={(event) => setSiteId(event.target.value)}
          >
            {activeSites.map((site) => (
              <option key={site.id} value={site.id}>{site.siteName}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
          Shift
          <select
            aria-label="Assignment shift"
            className="h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3"
            value={selectedShift?.id ?? ""}
            onChange={(event) => setScheduleId(event.target.value)}
          >
            {siteShifts.map((shift) => (
              <option key={shift.id} value={shift.id}>{shift.shiftName}</option>
            ))}
          </select>
        </label>
      </div>
      {selectedShift === null ? (
        <p className="mt-3 text-sm text-slate-500">No eligible shift is available on this site.</p>
      ) : (
        <>
          <p className="mt-3 text-sm text-[#64748B]">
            {orderedDayLabels(selectedShift.days) || "—"} · {selectedShift.plannedStartTime ?? "—"}
            {selectedShift.plannedStartTime === null ? "" : ` – ${endTime(selectedShift.plannedStartTime, selectedShift.expectedDurationMinutes)}`}
            {` · ${selectedShift.expectedDurationMinutes} minutes`}
          </p>
          <div className="mt-3">
            <AssignCleaner
              sessionId={sessionId}
              membershipId={membershipId}
              scheduleId={selectedShift.id}
              shiftName={selectedShift.shiftName}
              cleaners={[{ userId: cleaner.userId, name: cleanerTitle(cleaner), email: cleaner.email }]}
              lockedCleanerUserId={cleaner.userId}
              onAssigned={onAssigned}
            />
          </div>
        </>
      )}
    </section>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  detail,
  onClick,
}: {
  icon: typeof MapPin;
  label: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-[68px] items-center gap-2 rounded-[12px] border border-[#E2E8F0] bg-white p-2.5 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
      onClick={onClick}
    >
      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#D1FAE5] text-[#009E60]">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold text-slate-900">{label}</span>
        <span className="block text-[11px] text-slate-500">{detail}</span>
      </span>
    </button>
  );
}

function QuickAction({
  icon: Icon,
  label,
  detail,
  onClick,
}: {
  icon: typeof UserPlus;
  label: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-[72px] items-start gap-2 rounded-[12px] border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-left hover:bg-[#D1FAE5] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#009E60]" />
      <span>
        <span className="block text-sm font-semibold text-[#0F172A]">{label}</span>
        <span className="block text-xs text-[#64748B]">{detail}</span>
      </span>
    </button>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="min-w-0 break-words text-right text-slate-900">{value}</dd>
    </div>
  );
}

function StatusPill({ inactive }: { inactive: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium ${inactive ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#D1FAE5] text-[#047857]"}`}>
      {inactive ? <CircleMinus aria-hidden="true" className="size-3.5" /> : <CircleCheck aria-hidden="true" className="size-3.5" />}
      {inactive ? "Inactive" : "Active"}
    </span>
  );
}

function cleanerTitle(cleaner: Employee): string {
  const name = cleaner.name.trim();
  const email = cleaner.email.trim();
  if (name === "" || name.toLowerCase() === email.toLowerCase()) return email === "" ? "Cleaner" : email;
  return name;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function isOpenAssignment(
  assignment: SiteShift["assignments"][number],
  today: string,
): boolean {
  if (assignment.assignmentStatus === "ENDED") return false;
  if (assignment.startDate > today) return false;
  return assignment.endDate === null || assignment.endDate >= today;
}

function isCurrentAssignment(assignment: SiteShift["assignments"][number], cleaner: Employee | null): boolean {
  if (cleaner === null) return false;
  if (assignment.cleanerUserId !== cleaner.userId && assignment.cleanerEmail.trim().toLowerCase() !== cleaner.email.trim().toLowerCase()) {
    return false;
  }
  return isOpenAssignment(assignment, todayIso());
}

function shiftsForCleaner(shifts: SiteShift[], userId: string, email: string): SiteShift[] {
  const needle = email.trim().toLowerCase();
  return shifts.filter((shift) =>
    shift.assignments.some(
      (assignment) => assignment.cleanerUserId === userId || assignment.cleanerEmail.trim().toLowerCase() === needle,
    ),
  );
}

function assignedSitesFor(shifts: SiteShift[], cleaner: Employee): Set<string> {
  const sites = new Set<string>();
  for (const shift of shifts) {
    if (shift.assignments.some((assignment) => isCurrentAssignment(assignment, cleaner))) sites.add(shift.siteId);
  }
  return sites;
}

function readCleanerNavigation(): { cleanerId: string | null; tab: BoardTab } {
  const params = new URLSearchParams(window.location.search);
  const cleanerId = params.get("cleaner")?.trim() ?? "";
  const tab = params.get("cleanerTab");
  return {
    cleanerId: cleanerId === "" ? null : cleanerId,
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

async function requestSites(
  sessionId: string,
  membershipId: string,
): Promise<{ sites: SiteRow[] } | { error: true }> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const body = (await response.json()) as { outcome?: unknown; sites?: unknown };
    if (body.outcome !== "listed" || !Array.isArray(body.sites)) return { error: true };
    const sites: SiteRow[] = [];
    for (const item of body.sites) {
      if (item === null || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      if (
        typeof row.id !== "string" ||
        typeof row.siteName !== "string" ||
        typeof row.siteCode !== "string" ||
        typeof row.timezone !== "string" ||
        (row.status !== "DRAFT" && row.status !== "ACTIVE" && row.status !== "INACTIVE")
      ) {
        continue;
      }
      sites.push({
        id: row.id,
        siteName: row.siteName,
        siteCode: row.siteCode,
        status: row.status,
        timezone: row.timezone,
      });
    }
    return { sites };
  } catch {
    return { error: true };
  }
}

async function requestShifts(
  sessionId: string,
  membershipId: string,
): Promise<{ shifts: SiteShift[] } | { error: true }> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const body = (await response.json()) as { outcome?: unknown; shifts?: unknown };
    if (body.outcome !== "listed" || !Array.isArray(body.shifts)) return { error: true };
    return { shifts: body.shifts as SiteShift[] };
  } catch {
    return { error: true };
  }
}

async function requestAttendance(sessionId: string, membershipId: string): Promise<AttendanceRow[] | null> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/attendance/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const body = (await response.json()) as { outcome?: unknown; attendance?: unknown };
    if (body.outcome !== "listed" || !Array.isArray(body.attendance)) return null;
    return body.attendance as AttendanceRow[];
  } catch {
    return null;
  }
}

async function requestInspections(sessionId: string, membershipId: string): Promise<InspectionRecord[] | null> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/inspections/history`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const body = (await response.json()) as { outcome?: unknown; inspections?: unknown };
    if (body.outcome !== "listed" || !Array.isArray(body.inspections)) return null;
    return body.inspections as InspectionRecord[];
  } catch {
    return null;
  }
}

async function openDirectConversation(
  sessionId: string,
  membershipId: string,
  colleagueUserId: string,
): Promise<"opened" | "failed"> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/conversations/direct`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, colleagueUserId }),
    });
    const body = (await response.json()) as { outcome?: unknown };
    return body.outcome === "opened" ? "opened" : "failed";
  } catch {
    return "failed";
  }
}
