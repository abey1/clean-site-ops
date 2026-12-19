import { useState } from "react";
import { CalendarClock, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { shell } from "../../shell";
import { AssignCleaner, type CleanerChoice } from "./AssignCleaner";
import { CancelShift } from "./CancelShift";
import { EndAssignment } from "./EndAssignment";
import { ShiftForm, type ShiftFormValues } from "./ShiftForm";
import { type ShiftDay } from "./shift-display";
import { UpdateShift } from "./UpdateShift";

type CreatedShift = {
  id: string;
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
};

type CreateError = "details" | "site" | "session" | "closed" | "unavailable";

const CREATE_ERRORS: Record<CreateError, string> = {
  details: "Check the shift name, days, start time, duration, and dates. Choose at least one day. A shift can last up to 24 hours.",
  site: "That site cannot have a shift.",
  session: "This session cannot create a shift. Sign in again.",
  closed: "This business cannot create a shift right now.",
  unavailable: "The shift could not be created. Try again.",
};

const DAY_LABELS: Record<ShiftDay, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

const CREATE_DEFAULTS = {
  shiftName: "",
  days: ["MONDAY"] as ShiftDay[],
  plannedStartTime: "09:00",
  expectedDurationMinutes: 480,
  effectiveFrom: "",
  effectiveTo: null,
};

export function CreateShift({
  sessionId,
  membershipId,
  siteId,
  siteName,
  cleaners,
  onCreated,
  onCancel,
  showCreated = true,
  appearance = "default",
  startOpen = false,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  cleaners: CleanerChoice[];
  onCreated?: () => void;
  onCancel?: () => void;
  showCreated?: boolean;
  appearance?: "default" | "toolbar";
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [formKey, setFormKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CreateError | null>(null);
  const [created, setCreated] = useState<CreatedShift[]>([]);
  const [assignments, setAssignments] = useState<
    Record<string, Array<{ id: string; cleanerName: string; startDate: string; ended: boolean }>>
  >({});
  const errorMessage = error === null ? null : CREATE_ERRORS[error];

  function openForm() {
    setError(null);
    setFormKey((current) => current + 1);
    setOpen(true);
  }

  function closeForm() {
    if (submitting) return;
    setError(null);
    setOpen(false);
    onCancel?.();
  }

  async function submit(values: ShiftFormValues) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestCreate({
      sessionId,
      membershipId,
      siteId,
      shiftName: values.shiftName,
      days: values.days,
      plannedStartTime: values.plannedStartTime,
      expectedDurationMinutes: values.expectedDurationMinutes,
      effectiveFrom: values.effectiveFrom,
      effectiveTo: values.effectiveTo,
    });
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setCreated((current) => [...current, result.shift]);
    setOpen(false);
    onCreated?.();
  }

  return (
    <div className={appearance === "toolbar" ? "flex w-full flex-col gap-2" : "mt-2 flex flex-col gap-2"}>
      {showCreated ? created.map((shift) => (
        <div key={shift.id} className="flex flex-col gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            {shift.shiftName} · {shift.days.map((day) => DAY_LABELS[day]).join(", ")} · {shift.plannedStartTime} ·{" "}
            {shift.expectedDurationMinutes} minutes · from {shift.effectiveFrom}
            {shift.effectiveTo === null ? "" : ` to ${shift.effectiveTo}`}
            {shift.status === "CANCELLED" ? " · Cancelled" : ""}
          </p>
          {(assignments[shift.id] ?? []).map((assignment) => (
            <div key={assignment.id} className="flex flex-col gap-2">
              <p role="status" className="text-sm text-muted-foreground">
                {assignment.cleanerName} is assigned from {assignment.startDate}.
                {assignment.ended ? " · Ended" : ""}
              </p>
              {assignment.ended ? null : (
                <EndAssignment
                  sessionId={sessionId}
                  membershipId={membershipId}
                  assignmentId={assignment.id}
                  cleanerName={assignment.cleanerName}
                  onEnded={() => {
                    setAssignments((current) => ({
                      ...current,
                      [shift.id]: (current[shift.id] ?? []).map((item) =>
                        item.id === assignment.id ? { ...item, ended: true } : item,
                      ),
                    }));
                  }}
                />
              )}
            </div>
          ))}
          {shift.status === "CANCELLED" ? null : (
            <>
              <UpdateShift
                sessionId={sessionId}
                membershipId={membershipId}
                siteName={siteName}
                shift={shift}
                onUpdated={(saved) => {
                  setCreated((current) =>
                    current.map((item) => (item.id === saved.id ? { ...item, ...saved, status: item.status } : item)),
                  );
                }}
              />
              <CancelShift
                sessionId={sessionId}
                membershipId={membershipId}
                scheduleId={shift.id}
                shiftName={shift.shiftName}
                onCancelled={() => {
                  setCreated((current) =>
                    current.map((item) => (item.id === shift.id ? { ...item, status: "CANCELLED" } : item)),
                  );
                }}
              />
              {cleaners.length > 0 ? (
                <AssignCleaner
                  sessionId={sessionId}
                  membershipId={membershipId}
                  scheduleId={shift.id}
                  shiftName={shift.shiftName}
                  cleaners={cleaners}
                  onAssigned={(assignment) => {
                    setAssignments((current) => ({
                      ...current,
                      [shift.id]: [...(current[shift.id] ?? []), { ...assignment, ended: false }],
                    }));
                  }}
                />
              ) : null}
            </>
          )}
        </div>
      )) : null}
      {open ? (
        <ShiftForm
          key={formKey}
          mode="create"
          siteName={siteName}
          initial={CREATE_DEFAULTS}
          submitting={submitting}
          banner={errorMessage}
          submitLabel="Create shift"
          submittingLabel="Creating shift…"
          durationPlaceholder="Enter duration (e.g. 60)"
          onCancel={closeForm}
          onDirty={() => setError(null)}
          onSubmit={(values) => void submit(values)}
        />
      ) : startOpen ? null : appearance === "toolbar" ? (
        <button
          type="button"
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
          onClick={openForm}
        >
          <Plus aria-hidden="true" className="size-4" />
          <span>Add shift</span>
        </button>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          onClick={openForm}
        >
          <CalendarClock aria-hidden="true" />
          <span>{`Add a shift for ${siteName}`}</span>
        </Button>
      )}
    </div>
  );
}

async function requestCreate(input: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}): Promise<{ shift: CreatedShift } | { error: CreateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; shift?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; shift?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "created") {
    const shift = readShift(payload.shift);
    if (shift !== null) return { shift };
  }
  if (payload.error === "details" || payload.error === "site" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readDays(value: unknown): ShiftDay[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const selected: ShiftDay[] = [];
  for (const day of value) {
    if (
      day !== "MONDAY" &&
      day !== "TUESDAY" &&
      day !== "WEDNESDAY" &&
      day !== "THURSDAY" &&
      day !== "FRIDAY" &&
      day !== "SATURDAY" &&
      day !== "SUNDAY"
    ) {
      return null;
    }
    selected.push(day);
  }
  return selected;
}

function readShift(value: unknown): CreatedShift | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const days = readDays(record["days"]);
  if (
    typeof record["id"] !== "string" ||
    typeof record["shiftName"] !== "string" ||
    typeof record["plannedStartTime"] !== "string" ||
    typeof record["expectedDurationMinutes"] !== "number" ||
    typeof record["effectiveFrom"] !== "string" ||
    days === null
  ) {
    return null;
  }
  const effectiveTo = record["effectiveTo"];
  if (effectiveTo !== null && typeof effectiveTo !== "string") return null;
  return {
    id: record["id"],
    shiftName: record["shiftName"],
    days,
    plannedStartTime: record["plannedStartTime"],
    expectedDurationMinutes: record["expectedDurationMinutes"],
    effectiveFrom: record["effectiveFrom"],
    effectiveTo,
    status: record["status"] === "PAUSED" || record["status"] === "CANCELLED" ? record["status"] : "ACTIVE",
  };
}
