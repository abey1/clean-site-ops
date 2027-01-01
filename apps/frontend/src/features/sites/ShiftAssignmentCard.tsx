import { useEffect, useId, useRef, useState } from "react";
import {
  Calendar,
  Check,
  ChevronDown,
  CirclePause,
  Ellipsis,
  Loader2,
  OctagonMinus,
  Pencil,
  Trash2,
  User,
  UserPlus,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";
import { type CleanerChoice } from "./AssignCleaner";
import { InactiveSiteBanner } from "./ReactivateSite";
import {
  CleanerAvatar,
  formatAustralianDate,
  orderedDayLabels,
  scheduleSummary,
  ShiftSearchInput,
} from "./shift-display";

export type ShiftDay = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";

export type ShiftAssignment = {
  id: string;
  cleanerUserId: string;
  cleanerName: string;
  cleanerEmail: string;
  startDate: string;
  endDate: string | null;
  assignmentStatus: "ACTIVE" | "PAUSED" | "ENDED";
};

export type SiteShift = {
  id: string;
  siteId: string;
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
  assignments: ShiftAssignment[];
};

type ActionResult = { ok: true } | { ok: false; error: string };

export function AssignmentList({
  shifts,
  sessionId,
  membershipId,
  siteId,
  cleaners,
  siteInactive,
  canActivate,
  onChanged,
  onSiteReactivated,
  focusCleanerUserId,
  siteName,
  hideShiftCancel = false,
  showEnded = false,
}: {
  shifts: SiteShift[];
  sessionId: string;
  membershipId: string;
  siteId: string;
  cleaners: CleanerChoice[];
  siteInactive: boolean;
  canActivate: boolean;
  onChanged: () => void;
  onSiteReactivated: (status: "DRAFT" | "ACTIVE") => void;
  focusCleanerUserId?: string;
  siteName?: string;
  hideShiftCancel?: boolean;
  showEnded?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const scoped = focusCleanerUserId === undefined
    ? shifts
    : shifts.filter((shift) =>
        shift.assignments.some(
          (assignment) =>
            assignment.cleanerUserId === focusCleanerUserId &&
            (showEnded || assignment.assignmentStatus !== "ENDED"),
        ),
      );
  const visible = scoped.filter((shift) => {
    if (needle === "") return true;
    const cleanersOnShift = shift.assignments
      .filter((assignment) => showEnded || assignment.assignmentStatus !== "ENDED")
      .map((assignment) => `${assignment.cleanerName} ${assignment.cleanerEmail}`)
      .join(" ");
    return `${siteName ?? ""} ${shift.shiftName} ${cleanersOnShift}`.toLowerCase().includes(needle);
  });

  useEffect(() => {
    function closeMenus(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("[data-assignment-menu]") === null) {
        setOpenMenuId(null);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenuId(null);
    }
    document.addEventListener("mousedown", closeMenus);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeMenus);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {siteInactive ? (
        <InactiveSiteBanner
          sessionId={sessionId}
          membershipId={membershipId}
          siteId={siteId}
          description="Assignments cannot be changed while this site is inactive."
          canActivate={canActivate}
          onReactivated={onSiteReactivated}
        />
      ) : null}
      {siteName !== undefined ? <h3 className="text-sm font-semibold text-[#0F172A]">{siteName}</h3> : null}
      <ShiftSearchInput
        label={focusCleanerUserId === undefined ? "Search shifts or cleaner email" : "Search site or shift"}
        placeholder={
          focusCleanerUserId === undefined
            ? "Search shifts (e.g. Morning, sa health) or cleaner email (e.g. cleaner@example.com)"
            : "Search site name, site code, or shift name"
        }
        value={query}
        onChange={setQuery}
      />
      {visible.length === 0 ? (
        <p className="text-sm text-slate-500">
          {focusCleanerUserId === undefined ? "No shifts match that search." : "This cleaner has no current assignments."}
        </p>
      ) : (
        visible.map((shift) => (
          <ShiftAssignmentCard
            key={shift.id}
            shift={shift}
            sessionId={sessionId}
            membershipId={membershipId}
            cleaners={cleaners}
            siteInactive={siteInactive}
            {...(focusCleanerUserId === undefined ? {} : { focusCleanerUserId })}
            hideShiftCancel={hideShiftCancel}
            showEnded={showEnded}
            expanded={expandedShiftId === shift.id}
            menuOpen={openMenuId === shift.id}
            onToggleExpanded={() => {
              setOpenMenuId(null);
              setExpandedShiftId((current) => (current === shift.id ? null : shift.id));
            }}
            onToggleMenu={() => setOpenMenuId((current) => (current === shift.id ? null : shift.id))}
            onCloseMenu={() => setOpenMenuId(null)}
            onCollapse={() => setExpandedShiftId(null)}
            onChanged={onChanged}
          />
        ))
      )}
    </div>
  );
}

function ShiftAssignmentCard({
  shift,
  sessionId,
  membershipId,
  cleaners,
  siteInactive,
  expanded,
  menuOpen,
  onToggleExpanded,
  onToggleMenu,
  onCloseMenu,
  onCollapse,
  onChanged,
  focusCleanerUserId,
  hideShiftCancel,
  showEnded,
}: {
  shift: SiteShift;
  sessionId: string;
  membershipId: string;
  cleaners: CleanerChoice[];
  siteInactive: boolean;
  expanded: boolean;
  menuOpen: boolean;
  onToggleExpanded: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onCollapse: () => void;
  onChanged: () => void;
  focusCleanerUserId?: string;
  hideShiftCancel: boolean;
  showEnded: boolean;
}) {
  const openAssignments = shift.assignments.filter((assignment) => {
    if (focusCleanerUserId !== undefined && assignment.cleanerUserId !== focusCleanerUserId) return false;
    return showEnded || assignment.assignmentStatus !== "ENDED";
  });
  const assigned = openAssignments.length > 0;
  const onlyAssignment = openAssignments.length === 1 ? openAssignments[0] : null;
  const [choice, setChoice] = useState("");
  const [startDate, setStartDate] = useState(onlyAssignment?.startDate ?? "");
  const [endDate, setEndDate] = useState(onlyAssignment?.endDate ?? "");
  const [busy, setBusy] = useState<"assign" | "status" | "delete" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { notify } = usePageNotification();
  const submitting = busy !== null;
  const alreadyAssigned = openAssignments.some((assignment) => assignment.cleanerUserId === choice);
  const canEdit = !siteInactive && shift.status !== "CANCELLED";
  const canAssign = canEdit && choice !== "" && !alreadyAssigned && !submitting;
  const days = orderedDayLabels(shift.days);
  const schedule = scheduleSummary(shift.shiftName, days, shift.plannedStartTime, shift.expectedDurationMinutes);
  const pausedOnly = assigned && openAssignments.every((assignment) => assignment.assignmentStatus === "PAUSED");

  useEffect(() => {
    if (!expanded) return;
    setChoice(focusCleanerUserId ?? "");
    setStartDate(onlyAssignment?.startDate ?? "");
    setEndDate(onlyAssignment?.endDate ?? "");
    setError(null);
  }, [expanded, onlyAssignment?.startDate, onlyAssignment?.endDate, onlyAssignment?.id, focusCleanerUserId]);

  async function assign() {
    if (!canAssign) return;
    setBusy("assign");
    setError(null);
    const assignedResult = await requestAssignCleaner(sessionId, membershipId, shift.id, choice, startDate, endDate);
    setBusy(null);
    if (!assignedResult.ok) {
      setError(assignedResult.error);
      notify({
        variant: "error",
        title: "Unable to assign cleaner",
        description: assignedResult.error,
      });
      return;
    }
    notify({
      variant: "success",
      title: "Cleaner assigned successfully",
      description: "The cleaner has been assigned to this shift.",
    });
    onCollapse();
    onChanged();
  }

  async function setStatus(assignment: ShiftAssignment) {
    if (submitting || siteInactive) return;
    const nextStatus = assignment.assignmentStatus === "PAUSED" ? "ACTIVE" : "PAUSED";
    setBusy("status");
    setError(null);
    const updated = await requestSetAssignmentStatus(sessionId, membershipId, assignment.id, nextStatus);
    setBusy(null);
    onCloseMenu();
    if (!updated.ok) {
      setError(updated.error);
      notify({
        variant: "error",
        title: "Unable to update assignment",
        description: updated.error,
      });
      return;
    }
    notify({
      variant: "success",
      title: nextStatus === "PAUSED" ? "Assignment paused successfully" : "Assignment activated successfully",
      description: `${assignment.cleanerName} is now ${nextStatus === "PAUSED" ? "paused" : "active"} on this shift.`,
    });
    onChanged();
  }

  async function deleteAssignment(assignment: ShiftAssignment) {
    if (submitting || siteInactive) return;
    setBusy("delete");
    setError(null);
    const ended = await requestEndAssignment(sessionId, membershipId, assignment.id);
    setBusy(null);
    onCloseMenu();
    if (!ended.ok) {
      setError(ended.error);
      notify({
        variant: "error",
        title: "Unable to delete assignment",
        description: ended.error,
      });
      return;
    }
    notify({
      variant: "success",
      title: "Assignment deleted successfully",
      description: `${assignment.cleanerName} is no longer assigned to this shift.`,
    });
    onChanged();
  }

  async function cancelShift() {
    if (submitting || siteInactive || shift.status === "CANCELLED") return;
    setBusy("cancel");
    setError(null);
    const cancelled = await requestCancelShift(sessionId, membershipId, shift.id);
    setBusy(null);
    onCloseMenu();
    if (!cancelled.ok) {
      setError(cancelled.error);
      notify({
        variant: "error",
        title: "Unable to cancel shift",
        description: cancelled.error,
      });
      return;
    }
    notify({
      variant: "success",
      title: "Shift cancelled successfully",
      description: `${shift.shiftName} has been cancelled.`,
    });
    onChanged();
  }

  return (
    <article
      className="rounded-[12px] border p-4"
      style={
        assigned
          ? { backgroundColor: "#F0FDF7", borderColor: "#86DDB4" }
          : { backgroundColor: "#FFFFFF", borderColor: "#E2E8F0" }
      }
      aria-busy={submitting}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[19px] font-semibold text-[#0F172A]">
              {focusCleanerUserId === undefined ? `Assign to ${shift.shiftName}` : shift.shiftName}
            </h3>
            <AssignmentStatusPill
              cancelled={shift.status === "CANCELLED"}
              assigned={assigned}
              paused={pausedOnly}
            />
          </div>
          <div className="mt-3 flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between lg:gap-4">
            <div className="flex min-w-0 flex-col gap-2">
              {assigned ? (
                openAssignments.map((assignment) => (
                  <div key={assignment.id} className="flex items-start gap-2">
                    <CleanerAvatar name={assignment.cleanerName} email={assignment.cleanerEmail} size={34} />
                    <div className="min-w-0 text-[14px] text-[#0F172A]">
                      <p className="break-words">
                        Current cleaner: {assignment.cleanerName}
                        {assignment.cleanerEmail === "" ? "" : ` · ${assignment.cleanerEmail}`}
                      </p>
                      <p className="text-[13px] text-[#64748B]">
                        {formatAustralianDate(assignment.startDate)}
                        {assignment.endDate === null ? "" : ` to ${formatAustralianDate(assignment.endDate)}`}
                        {assignment.assignmentStatus === "PAUSED" ? " · Paused" : ""}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-[34px] items-center justify-center rounded-full bg-slate-100 text-slate-500">
                    <User aria-hidden="true" className="size-4" />
                  </span>
                  <p className="text-[14px] text-[#0F172A]">Current cleaner: None</p>
                </div>
              )}
            </div>
            <p className="flex items-start gap-2 text-[13px] text-[#475569] lg:max-w-[55%] lg:justify-end lg:text-right">
              <Calendar aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{schedule}</span>
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={expanded ? `Collapse assignment form for ${shift.shiftName}` : `Edit assignment for ${shift.shiftName}`}
            aria-expanded={expanded}
            disabled={!canEdit || submitting}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
            onClick={onToggleExpanded}
          >
            <Pencil aria-hidden="true" className="size-[18px]" />
          </button>
          <div className="relative" data-assignment-menu="">
            <button
              type="button"
              aria-label={`More actions for ${shift.shiftName}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="inline-flex size-9 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
              onClick={onToggleMenu}
            >
              <Ellipsis aria-hidden="true" className="size-[18px]" />
            </button>
            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 z-20 mt-1 flex min-w-[210px] flex-col rounded-[12px] border border-[#E2E8F0] bg-white p-1.5 shadow-md"
              >
                {openAssignments.filter((assignment) => assignment.assignmentStatus !== "ENDED").map((assignment) => (
                  <div key={assignment.id}>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-[#0F172A] hover:bg-slate-100 disabled:text-[#94A3B8]"
                      disabled={siteInactive || submitting}
                      onClick={() => void setStatus(assignment)}
                    >
                      <CirclePause aria-hidden="true" className="size-4" />
                      {assignment.assignmentStatus === "PAUSED" ? "Activate assignment" : "Pause assignment"}
                      {openAssignments.length > 1 ? ` · ${assignment.cleanerName}` : ""}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-[#DC2626] hover:bg-[#FEF2F2] disabled:text-[#94A3B8]"
                      disabled={siteInactive || submitting}
                      onClick={() => void deleteAssignment(assignment)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      Delete assignment{openAssignments.length > 1 ? ` · ${assignment.cleanerName}` : ""}
                    </button>
                  </div>
                ))}
                {hideShiftCancel ? null : (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-[#DC2626] hover:bg-[#FEF2F2] disabled:text-[#94A3B8]"
                    disabled={siteInactive || shift.status === "CANCELLED" || submitting}
                    onClick={() => void cancelShift()}
                  >
                    <OctagonMinus aria-hidden="true" className="size-4" />
                    Cancel shift
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {shift.status === "CANCELLED" ? <p className="mt-3 text-sm text-slate-500">This shift is cancelled.</p> : null}
      {submitting ? (
        <p role="status" className="mt-3 inline-flex items-center gap-2 text-sm text-slate-500">
          <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
          Updating assignment…
        </p>
      ) : null}
      {error !== null ? <p role="alert" className="mt-3 text-sm text-red-600">{error}</p> : null}
      {expanded && canEdit ? (
        <form
          className="mt-4 rounded-[10px] border border-[#E2E8F0] bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void assign();
          }}
        >
          {focusCleanerUserId === undefined ? (
            <CleanerSelect
              shiftName={shift.shiftName}
              cleaners={cleaners}
              value={choice}
              disabled={submitting || cleaners.length === 0}
              onChange={(userId) => {
                setChoice(userId);
                setError(null);
              }}
            />
          ) : (
            <p className="text-sm text-[#0F172A]">
              {cleaners.find((cleaner) => cleaner.userId === focusCleanerUserId)?.name ?? "Selected cleaner"}
            </p>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium text-[#0F172A]">
              <span>
                From date <span className="text-red-600">*</span>
              </span>
              <span className="relative">
                <Input
                  aria-label={`Assignment start for ${shift.shiftName}`}
                  type="date"
                  required
                  value={startDate}
                  disabled={submitting}
                  className="h-11 rounded-lg border-[#CBD5E1] bg-white pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </span>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-[#0F172A]">
              To date
              <span className="relative">
                <Input
                  aria-label={`Assignment end for ${shift.shiftName}`}
                  type="date"
                  value={endDate}
                  disabled={submitting}
                  className="h-11 rounded-lg border-[#CBD5E1] bg-white pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </span>
            </label>
          </div>
          {cleaners.length === 0 ? <p className="mt-3 text-sm text-slate-500">Invite a cleaner before assigning this shift.</p> : null}
          {alreadyAssigned ? <p className="mt-3 text-sm text-slate-500">That cleaner is already assigned to this shift.</p> : null}
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={!canAssign}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-[15px] font-medium text-white sm:w-auto disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
              style={canAssign ? { backgroundColor: "#009E60" } : undefined}
              onMouseEnter={(event) => {
                if (canAssign) event.currentTarget.style.backgroundColor = "#008552";
              }}
              onMouseLeave={(event) => {
                if (canAssign) event.currentTarget.style.backgroundColor = "#009E60";
              }}
            >
              {busy === "assign" ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <UserPlus aria-hidden="true" className="size-4" />}
              {busy === "assign" ? "Assigning cleaner…" : "Assign cleaner"}
            </button>
          </div>
        </form>
      ) : null}
    </article>
  );
}

function AssignmentStatusPill({
  cancelled,
  assigned,
  paused,
}: {
  cancelled: boolean;
  assigned: boolean;
  paused: boolean;
}) {
  if (cancelled) {
    return <span className="rounded-full bg-[#F1F5F9] px-3 py-1 text-[13px] font-medium text-[#475569]">Cancelled</span>;
  }
  if (!assigned) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-3 py-1 text-[13px] font-medium text-[#475569]">
        <User aria-hidden="true" className="size-3.5" />
        Not assigned
      </span>
    );
  }
  if (paused) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-[13px] font-medium text-amber-800">
        <CirclePause aria-hidden="true" className="size-3.5" />
        Paused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#D1FAE5] px-3 py-1 text-[13px] font-medium text-[#008A45]">
      <span className="inline-flex size-4 items-center justify-center rounded-full bg-[#008A45] text-white">
        <Check aria-hidden="true" className="size-3" />
      </span>
      Assigned
    </span>
  );
}

function CleanerSelect({
  shiftName,
  cleaners,
  value,
  disabled,
  onChange,
}: {
  shiftName: string;
  cleaners: CleanerChoice[];
  value: string;
  disabled: boolean;
  onChange: (userId: string) => void;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = cleaners.find((cleaner) => cleaner.userId === value) ?? null;

  useEffect(() => {
    function close(event: MouseEvent) {
      if (rootRef.current !== null && event.target instanceof Node && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function choose(userId: string) {
    onChange(userId);
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      <p id={`${id}-label`} className="mb-1 text-sm font-medium text-[#0F172A]">Choose a cleaner</p>
      <button
        type="button"
        aria-labelledby={`${id}-label`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Cleaner for ${shiftName}`}
        disabled={disabled}
        className={`flex min-h-[58px] w-full items-center gap-3 rounded-lg border bg-white px-3 text-left focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:bg-[#F8FAFC] ${
          selected === null ? "border-[#CBD5E1]" : "border-[#86DDB4]"
        }`}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            return;
          }
          if (!open && (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex(Math.max(0, cleaners.findIndex((cleaner) => cleaner.userId === value)));
            return;
          }
          if (!open) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((current) => Math.min(cleaners.length - 1, current + 1));
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((current) => Math.max(0, current - 1));
          }
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            const next = cleaners[activeIndex];
            if (next !== undefined) choose(next.userId);
          }
        }}
      >
        {selected === null ? (
          <span className="inline-flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <User aria-hidden="true" className="size-4" />
          </span>
        ) : (
          <CleanerAvatar name={selected.name} email={selected.email ?? ""} size={40} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-[#0F172A]">
            {selected === null ? "Choose a cleaner" : selected.email ?? selected.name}
          </span>
          <span className="block text-[13px] text-[#64748B]">{selected === null ? "Cleaning Staff" : selected.name}</span>
        </span>
        <ChevronDown aria-hidden="true" className="size-4 text-slate-500" />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={`Cleaners for ${shiftName}`}
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-[10px] border border-[#E2E8F0] bg-white p-1 shadow-md"
        >
          {cleaners.map((cleaner, index) => (
            <li key={cleaner.userId} role="option" aria-selected={cleaner.userId === value}>
              <button
                type="button"
                className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50 ${index === activeIndex ? "bg-slate-50" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(cleaner.userId)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveIndex((current) => Math.min(cleaners.length - 1, current + 1));
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveIndex((current) => Math.max(0, current - 1));
                  }
                  if (event.key === "Enter") {
                    event.preventDefault();
                    const next = cleaners[activeIndex];
                    if (next !== undefined) choose(next.userId);
                  }
                  if (event.key === "Escape") setOpen(false);
                }}
              >
                <CleanerAvatar name={cleaner.name} email={cleaner.email ?? ""} size={34} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-[#0F172A]">{cleaner.name}</span>
                  <span className="block truncate text-[13px] text-[#64748B]">{cleaner.email ?? "Cleaning Staff"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

async function requestEndAssignment(sessionId: string, membershipId: string, assignmentId: string): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assignments/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, assignmentId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "ended") return { ok: true };
    if (payload.error === "ended") return { ok: false, error: "This assignment has already been deleted." };
    if (payload.error === "assignment") return { ok: false, error: "That assignment cannot be deleted." };
    if (payload.error === "session") return { ok: false, error: "This session cannot delete an assignment. Sign in again." };
    return { ok: false, error: "The assignment could not be deleted. Try again." };
  } catch {
    return { ok: false, error: "The assignment could not be deleted. Try again." };
  }
}

async function requestSetAssignmentStatus(
  sessionId: string,
  membershipId: string,
  assignmentId: string,
  assignmentStatus: "ACTIVE" | "PAUSED",
): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assignments/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, assignmentId, assignmentStatus }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "updated") return { ok: true };
    if (payload.error === "ended") return { ok: false, error: "This assignment has already been deleted." };
    if (payload.error === "assignment") return { ok: false, error: "That assignment cannot be updated." };
    if (payload.error === "details") return { ok: false, error: "Choose active or paused for this assignment." };
    if (payload.error === "session") return { ok: false, error: "This session cannot update an assignment. Sign in again." };
    return { ok: false, error: "The assignment could not be updated. Try again." };
  } catch {
    return { ok: false, error: "The assignment could not be updated. Try again." };
  }
}

async function requestCancelShift(sessionId: string, membershipId: string, scheduleId: string): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, scheduleId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "cancelled") return { ok: true };
    if (payload.error === "cancelled") return { ok: false, error: "This shift is already cancelled." };
    if (payload.error === "schedule") return { ok: false, error: "That shift cannot be cancelled." };
    if (payload.error === "session") return { ok: false, error: "This session cannot cancel a shift. Sign in again." };
    return { ok: false, error: "The shift could not be cancelled. Try again." };
  } catch {
    return { ok: false, error: "The shift could not be cancelled. Try again." };
  }
}

async function requestAssignCleaner(
  sessionId: string,
  membershipId: string,
  scheduleId: string,
  cleanerUserId: string,
  startDate: string,
  endDate: string,
): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assign`, {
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
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "assigned") return { ok: true };
    if (payload.error === "assigned") return { ok: false, error: "That cleaner is already assigned to this shift." };
    if (payload.error === "cancelled") return { ok: false, error: "This shift is cancelled." };
    if (payload.error === "cleaner") return { ok: false, error: "Choose an active cleaner in this business." };
    if (payload.error === "details") return { ok: false, error: "Choose a start date. The end date must be on or after the start date." };
    if (payload.error === "schedule") return { ok: false, error: "That shift cannot take a cleaner." };
    if (payload.error === "session") return { ok: false, error: "This session cannot assign a cleaner. Sign in again." };
    return { ok: false, error: "The cleaner could not be assigned. Try again." };
  } catch {
    return { ok: false, error: "The cleaner could not be assigned. Try again." };
  }
}
