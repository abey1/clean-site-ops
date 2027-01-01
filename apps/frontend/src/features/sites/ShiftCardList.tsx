import { useEffect, useRef, useState } from "react";
import { Calendar, CalendarRange, Ellipsis, Pencil, Plus, X } from "lucide-react";

import { ActivateShift } from "./ActivateShift";
import { CancelShift } from "./CancelShift";
import { CreateShift } from "./CreateShift";
import { type SiteShift } from "./ShiftAssignmentCard";
import {
  CleanerAvatar,
  cleanerDisplayName,
  formatShiftPeriod,
  iconActionClassName,
  orderedDayLabels,
  scheduleSummary,
  ShiftSearchInput,
  ShiftStatusPill,
  todayInTimeZone,
  UnassignedAvatar,
} from "./shift-display";
import { usePageNotification } from "../shell/page-notification";
import { UpdateShift } from "./UpdateShift";

export function ShiftCardList({
  shifts,
  sessionId,
  membershipId,
  siteId,
  siteName,
  siteInactive,
  siteTimezone,
  canCreate,
  onChanged,
}: {
  shifts: SiteShift[];
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  siteInactive: boolean;
  siteTimezone: string;
  canCreate: boolean;
  onChanged: () => void;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const { notify } = usePageNotification();
  const [focusEditId, setFocusEditId] = useState<string | null>(null);
  const [focusAdd, setFocusAdd] = useState(false);
  const editButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const addShiftButton = useRef<HTMLButtonElement | null>(null);
  const needle = query.trim().toLowerCase();
  const today = todayInTimeZone(siteTimezone);
  const visible = shifts.filter((shift) => {
    if (needle === "") return true;
    const cleanersOnShift = shift.assignments
      .map((assignment) => `${assignment.cleanerName} ${assignment.cleanerEmail}`)
      .join(" ");
    return `${shift.shiftName} ${cleanersOnShift}`.toLowerCase().includes(needle);
  });

  useEffect(() => {
    function closeMenus(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("[data-shift-menu]") === null) {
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

  useEffect(() => {
    if (focusEditId === null || editingShiftId !== null) return;
    editButtons.current[focusEditId]?.focus();
    setFocusEditId(null);
  }, [editingShiftId, focusEditId]);

  useEffect(() => {
    if (creating || !focusAdd) return;
    addShiftButton.current?.focus();
    setFocusAdd(false);
  }, [creating, focusAdd]);

  function closeEditor(shiftId: string) {
    setEditingShiftId(null);
    setFocusEditId(shiftId);
  }

  return (
    <div className="flex flex-col gap-4">
      {creating ? null : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <ShiftSearchInput
            label="Search shifts"
            placeholder="Search shifts (e.g. Morning, sa health)"
            value={query}
            onChange={setQuery}
          />
          {canCreate ? (
            <button
              ref={addShiftButton}
              type="button"
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
              onClick={() => {
                setOpenMenuId(null);
                setCreating(true);
              }}
            >
              <Plus aria-hidden="true" className="size-4" />
              <span>Add shift</span>
            </button>
          ) : null}
        </div>
      )}
      {creating ? (
        <CreateShift
          sessionId={sessionId}
          membershipId={membershipId}
          siteId={siteId}
          siteName={siteName}
          cleaners={[]}
          showCreated={false}
          appearance="toolbar"
          startOpen
          onCancel={() => {
            setCreating(false);
            setFocusAdd(true);
          }}
          onCreated={() => {
            setCreating(false);
            notify({
              variant: "success",
              title: "Shift created successfully",
              description: `A new shift has been added to ${siteName}.`,
            });
            onChanged();
          }}
        />
      ) : null}
      {shifts.length === 0 ? (
        creating ? null : (
        <div className="rounded-[12px] border border-dashed border-[#E2E8F0] bg-white px-4 py-8 text-center">
          <p role="status" className="text-sm text-[#64748B]">No shifts are saved for this site.</p>
          {canCreate ? (
            <button
              type="button"
              className="mt-4 inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552]"
              onClick={() => {
                setCreating(true);
              }}
            >
              <Plus aria-hidden="true" className="size-4" />
              <span>Add shift</span>
            </button>
          ) : null}
        </div>
        )
      ) : visible.length === 0 ? (
        <p role="status" className="text-sm text-[#64748B]">No matching shifts found.</p>
      ) : (
        visible.map((shift) => (
          <ShiftCard
            key={shift.id}
            shift={shift}
            sessionId={sessionId}
            membershipId={membershipId}
            siteId={siteId}
            siteName={siteName}
            siteInactive={siteInactive}
            today={today}
            editing={editingShiftId === shift.id}
            menuOpen={openMenuId === shift.id}
            editButtonRef={(node) => {
              editButtons.current[shift.id] = node;
            }}
            onEdit={() => {
              setOpenMenuId(null);
              setEditingShiftId(shift.id);
            }}
            onCancelEdit={() => closeEditor(shift.id)}
            onToggleMenu={() => setOpenMenuId((current) => (current === shift.id ? null : shift.id))}
            onCloseMenu={() => setOpenMenuId(null)}
            onChanged={() => {
              setEditingShiftId(null);
              setOpenMenuId(null);
              onChanged();
            }}
            onUpdated={() => {
              setEditingShiftId(null);
              setOpenMenuId(null);
              setFocusEditId(shift.id);
              onChanged();
            }}
            onActivated={(shiftName) => {
              setEditingShiftId(null);
              setOpenMenuId(null);
              notify({
                variant: "success",
                title: "Shift activated successfully",
                description: `${shiftName} is active again.`,
              });
              onChanged();
            }}
          />
        ))
      )}
    </div>
  );
}

function ShiftCard({
  shift,
  sessionId,
  membershipId,
  siteId,
  siteName,
  siteInactive,
  today,
  editing,
  menuOpen,
  editButtonRef,
  onEdit,
  onCancelEdit,
  onToggleMenu,
  onCloseMenu,
  onChanged,
  onUpdated,
  onActivated,
}: {
  shift: SiteShift;
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  siteInactive: boolean;
  today: string;
  editing: boolean;
  menuOpen: boolean;
  editButtonRef: (node: HTMLButtonElement | null) => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onChanged: () => void;
  onUpdated: () => void;
  onActivated: (shiftName: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const cancelled = shift.status === "CANCELLED";
  const ended = shift.effectiveTo !== null && shift.effectiveTo < today;
  const canEdit = !siteInactive && !cancelled && !ended && shift.plannedStartTime !== null;
  const canCancel = !siteInactive && !cancelled;
  const canOpenMenu = cancelled || canCancel;
  const activateBlockedReason = siteInactive
    ? "Activate the site before activating this shift."
    : ended
      ? "This shift has already ended."
      : null;
  const visibleAssignments = cancelled
    ? shift.assignments
    : shift.assignments.filter((assignment) => assignment.assignmentStatus !== "ENDED");
  const days = orderedDayLabels(shift.days);
  const schedule = scheduleSummary(shift.shiftName, days, shift.plannedStartTime, shift.expectedDurationMinutes);
  const activeCard = shift.status === "ACTIVE";
  const editLabel = cancelled ? "Activate this shift before editing." : `Edit ${shift.shiftName}`;

  return (
    <div className="flex flex-col">
    <article
      className={
        activeCard
          ? `rounded-[14px] border border-[#86DDB4] bg-[#F0FDF7] text-[#0F172A] ${editing ? "p-5 sm:p-6" : "p-4 sm:p-5"}`
          : "rounded-[12px] border border-[#E2E8F0] bg-white p-4 text-[#0F172A] sm:p-5"
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="text-[19px] font-semibold break-words text-[#0F172A]">{shift.shiftName}</h3>
          <ShiftStatusPill status={shift.status} />
        </div>
        {editing && canEdit ? (
          <button
            type="button"
            aria-label="Close shift editor"
            className="inline-flex size-10 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
            onClick={onCancelEdit}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        ) : (
        <div className="flex shrink-0 items-center gap-2">
          <button
            ref={editButtonRef}
            type="button"
            aria-label={`Edit ${shift.shiftName}`}
            title={editLabel}
            disabled={!canEdit || editing}
            className={`${iconActionClassName} disabled:cursor-not-allowed`}
            onClick={onEdit}
          >
            <Pencil aria-hidden="true" className="size-[18px]" />
          </button>
          <div className="relative" data-shift-menu="">
            <button
              type="button"
              aria-label={`More actions for ${shift.shiftName}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              disabled={!canOpenMenu}
              className={iconActionClassName}
              onClick={onToggleMenu}
            >
              <Ellipsis aria-hidden="true" className="size-[18px]" />
            </button>
            {menuOpen && canOpenMenu ? (
              <div
                role="menu"
                className="absolute right-0 z-20 mt-1 flex min-w-[190px] flex-col rounded-[12px] border border-[#E2E8F0] bg-white p-1.5 shadow-md"
              >
                {cancelled ? null : (
                  <CancelShift
                    sessionId={sessionId}
                    membershipId={membershipId}
                    scheduleId={shift.id}
                    shiftName={shift.shiftName}
                    appearance="menu"
                    onCancelled={() => {
                      onCloseMenu();
                      onChanged();
                    }}
                  />
                )}
                {cancelled ? (
                  <ActivateShift
                    sessionId={sessionId}
                    membershipId={membershipId}
                    siteId={siteId}
                    scheduleId={shift.id}
                    shiftName={shift.shiftName}
                    menuOpen
                    confirming={confirming}
                    disabled={activateBlockedReason !== null}
                    disabledReason={activateBlockedReason}
                    onConfirmingChange={(next) => {
                      setConfirming(next);
                      if (next) onCloseMenu();
                    }}
                    onActivated={() => onActivated(shift.shiftName)}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        )}
      </div>
      {cancelled && confirming && !menuOpen ? (
        <ActivateShift
          sessionId={sessionId}
          membershipId={membershipId}
          siteId={siteId}
          scheduleId={shift.id}
          shiftName={shift.shiftName}
          menuOpen={false}
          confirming
          disabled={activateBlockedReason !== null}
          disabledReason={activateBlockedReason}
          onConfirmingChange={setConfirming}
          onActivated={() => onActivated(shift.shiftName)}
        />
      ) : null}
      <div className="mt-3 flex flex-col gap-1.5">
        {visibleAssignments.length === 0 ? (
          <div className="flex items-start gap-2.5">
            <UnassignedAvatar size={editing ? 44 : 38} />
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="text-[14px] text-[#0F172A]">Cleaner: None</p>
              <ScheduleLines schedule={schedule} period={formatShiftPeriod(shift.effectiveFrom, shift.effectiveTo)} />
            </div>
          </div>
        ) : (
          <>
            {visibleAssignments.map((assignment) => (
              <div key={assignment.id} className="flex items-start gap-2.5">
                <CleanerAvatar name={assignment.cleanerName} email={assignment.cleanerEmail} size={editing ? 44 : 38} />
                <p className="min-w-0 break-words pt-2 text-[14px] text-[#0F172A]">
                  {cleanerLabel(cancelled, assignment.assignmentStatus)}
                  {cleanerDisplayName(assignment.cleanerName, assignment.cleanerEmail)}
                </p>
              </div>
            ))}
            <div className="flex items-start gap-2.5">
              <span aria-hidden="true" className={editing ? "w-[44px] shrink-0" : "w-[38px] shrink-0"} />
              <ScheduleLines schedule={schedule} period={formatShiftPeriod(shift.effectiveFrom, shift.effectiveTo)} />
            </div>
          </>
        )}
      </div>
    </article>
      {editing && canEdit && shift.plannedStartTime !== null ? (
        <UpdateShift
          sessionId={sessionId}
          membershipId={membershipId}
          siteName={siteName}
          startOpen
          shift={{
            id: shift.id,
            shiftName: shift.shiftName,
            days: shift.days,
            plannedStartTime: shift.plannedStartTime,
            expectedDurationMinutes: shift.expectedDurationMinutes,
            effectiveFrom: shift.effectiveFrom,
            effectiveTo: shift.effectiveTo,
          }}
          onCancel={onCancelEdit}
          onUpdated={onUpdated}
        />
      ) : null}
    </div>
  );
}

function ScheduleLines({ schedule, period }: { schedule: string; period: string }) {
  return (
    <>
      <p className="flex items-start gap-2 text-[13px] text-[#475569]">
        <Calendar aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">{schedule}</span>
      </p>
      <p className="flex items-start gap-2 text-[13px] text-[#475569]">
        <CalendarRange aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{period}</span>
      </p>
    </>
  );
}

function cleanerLabel(cancelled: boolean, assignmentStatus: "ACTIVE" | "PAUSED" | "ENDED"): string {
  if (cancelled || assignmentStatus === "ENDED") return "Previous cleaner: ";
  if (assignmentStatus === "PAUSED") return "Paused cleaner: ";
  return "Cleaner: ";
}
