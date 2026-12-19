import { useState, type FormEvent } from "react";
import { AlertCircle, CalendarClock, CheckCircle2, Loader2, Plus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";
import { AssignCleaner, type CleanerChoice } from "./AssignCleaner";
import { CancelShift } from "./CancelShift";
import { EndAssignment } from "./EndAssignment";
import { UpdateShift } from "./UpdateShift";

const DAYS = [
  ["MONDAY", "Monday"],
  ["TUESDAY", "Tuesday"],
  ["WEDNESDAY", "Wednesday"],
  ["THURSDAY", "Thursday"],
  ["FRIDAY", "Friday"],
  ["SATURDAY", "Saturday"],
  ["SUNDAY", "Sunday"],
] as const;

type DayOfWeek = (typeof DAYS)[number][0];

type CreatedShift = {
  id: string;
  shiftName: string;
  days: DayOfWeek[];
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

const DAY_LABELS: Record<DayOfWeek, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

export function CreateShift({
  sessionId,
  membershipId,
  siteId,
  siteName,
  cleaners,
  onCreated,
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
  showCreated?: boolean;
  appearance?: "default" | "toolbar";
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [shiftName, setShiftName] = useState("");
  const [selectedDays, setSelectedDays] = useState<DayOfWeek[]>(["MONDAY"]);
  const [plannedStartTime, setPlannedStartTime] = useState("09:00");
  const [duration, setDuration] = useState("480");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [effectiveTo, setEffectiveTo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CreateError | null>(null);
  const [created, setCreated] = useState<CreatedShift[]>([]);
  const [assignments, setAssignments] = useState<
    Record<string, Array<{ id: string; cleanerName: string; startDate: string; ended: boolean }>>
  >({});
  const errorMessage = error === null ? null : CREATE_ERRORS[error];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const expectedDurationMinutes = Number(duration);
    if (!Number.isInteger(expectedDurationMinutes) || selectedDays.length === 0) {
      setError("details");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await requestCreate({
      sessionId,
      membershipId,
      siteId,
      shiftName,
      days: selectedDays,
      plannedStartTime,
      expectedDurationMinutes,
      effectiveFrom,
      effectiveTo: effectiveTo === "" ? null : effectiveTo,
    });
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setCreated((current) => [...current, result.shift]);
    setShiftName("");
    setEffectiveTo("");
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
        <form className="flex flex-col gap-2" onSubmit={(event) => void submit(event)}>
          {errorMessage !== null ? (
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}
          <Input
            aria-label={`Shift name for ${siteName}`}
            placeholder="Shift name"
            value={shiftName}
            disabled={submitting}
            onChange={(event) => setShiftName(event.target.value)}
            required
            maxLength={100}
          />
          <fieldset className="flex flex-col gap-1" disabled={submitting}>
            <legend className="text-sm text-foreground">{`Days for ${siteName}`}</legend>
            {DAYS.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={selectedDays.includes(value)}
                  onChange={() => {
                    setSelectedDays((current) =>
                      current.includes(value) ? current.filter((day) => day !== value) : [...current, value],
                    );
                    setError(null);
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <Input
            aria-label={`Start time for ${siteName}`}
            type="time"
            value={plannedStartTime}
            disabled={submitting}
            onChange={(event) => setPlannedStartTime(event.target.value)}
            required
          />
          <Input
            aria-label={`Duration in minutes for ${siteName}`}
            type="number"
            min={1}
            max={1440}
            step={1}
            value={duration}
            disabled={submitting}
            onChange={(event) => setDuration(event.target.value)}
            required
          />
          <Input
            aria-label={`Effective from for ${siteName}`}
            type="date"
            value={effectiveFrom}
            disabled={submitting}
            onChange={(event) => setEffectiveFrom(event.target.value)}
            required
          />
          <Input
            aria-label={`Effective to for ${siteName}`}
            type="date"
            value={effectiveTo}
            disabled={submitting}
            onChange={(event) => setEffectiveTo(event.target.value)}
          />
          <Button type="submit" variant="outline" className="w-full @sm:w-auto @sm:self-start" disabled={submitting}>
            {submitting ? (
              <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
            ) : (
              <CheckCircle2 aria-hidden="true" />
            )}
            <span>{submitting ? "Creating shift…" : "Create shift"}</span>
          </Button>
        </form>
      ) : startOpen ? null : appearance === "toolbar" ? (
        <button
          type="button"
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-5 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
          onClick={() => setOpen(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          <span>Add shift</span>
        </button>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          onClick={() => setOpen(true)}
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
  days: DayOfWeek[];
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

function readDays(value: unknown): DayOfWeek[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const selected: DayOfWeek[] = [];
  for (const day of value) {
    if (!DAYS.some(([known]) => known === day)) return null;
    selected.push(day as DayOfWeek);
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
