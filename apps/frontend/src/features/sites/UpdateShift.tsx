import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Pencil } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";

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

export type EditableShift = {
  id: string;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
};

type UpdateError = "details" | "schedule" | "cancelled" | "future" | "session" | "closed" | "unavailable";

const UPDATE_ERRORS: Record<UpdateError, string> = {
  details: "Check the shift name, days, start time, duration, and dates. Choose at least one day. A shift can last up to 24 hours.",
  schedule: "That shift cannot be changed.",
  cancelled: "This shift is cancelled.",
  future: "This shift has already ended.",
  session: "This session cannot change a shift. Sign in again.",
  closed: "This business cannot change a shift right now.",
  unavailable: "The shift could not be saved. Try again.",
};

export function UpdateShift({
  sessionId,
  membershipId,
  siteName,
  shift,
  onUpdated,
  startOpen = false,
}: {
  sessionId: string;
  membershipId: string;
  siteName: string;
  shift: EditableShift;
  onUpdated: (shift: EditableShift) => void;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [shiftName, setShiftName] = useState(shift.shiftName);
  const [selectedDays, setSelectedDays] = useState<DayOfWeek[]>(shift.days);
  const [plannedStartTime, setPlannedStartTime] = useState(shift.plannedStartTime);
  const [duration, setDuration] = useState(String(shift.expectedDurationMinutes));
  const [effectiveFrom, setEffectiveFrom] = useState(shift.effectiveFrom);
  const [effectiveTo, setEffectiveTo] = useState(shift.effectiveTo ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<UpdateError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : UPDATE_ERRORS[error];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const expectedDurationMinutes = Number(duration);
    if (!Number.isInteger(expectedDurationMinutes) || selectedDays.length === 0) {
      setError("details");
      setNote(null);
      return;
    }
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestUpdate({
      sessionId,
      membershipId,
      scheduleId: shift.id,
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
    setNote("The shift was saved.");
    setOpen(false);
    onUpdated(result.shift);
  }

  if (!open) {
    if (startOpen) {
      return note !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ) : null;
    }
    return (
      <div className="flex flex-col gap-2">
        {note !== null ? (
          <Alert variant="success" role="status">
            <CheckCircle2 aria-hidden="true" />
            <AlertDescription>{note}</AlertDescription>
          </Alert>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          onClick={() => setOpen(true)}
        >
          <Pencil aria-hidden="true" />
          <span>{`Edit ${shift.shiftName}`}</span>
        </Button>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => void submit(event)}>
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Input
        aria-label={`Shift name for ${siteName}`}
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
        {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Pencil aria-hidden="true" />}
        <span>{submitting ? "Saving shift…" : "Save shift"}</span>
      </Button>
    </form>
  );
}

async function requestUpdate(input: {
  sessionId: string;
  membershipId: string;
  scheduleId: string;
  shiftName: string;
  days: DayOfWeek[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}): Promise<{ shift: EditableShift } | { error: UpdateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/update`, {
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
  if (payload.outcome === "updated") {
    const shift = readShift(payload.shift);
    if (shift !== null) return { shift };
  }
  if (
    payload.error === "details" ||
    payload.error === "schedule" ||
    payload.error === "cancelled" ||
    payload.error === "future" ||
    payload.error === "session"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readShift(value: unknown): EditableShift | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record["days"]) || record["days"].length === 0) return null;
  const selected: DayOfWeek[] = [];
  for (const day of record["days"]) {
    if (!DAYS.some(([known]) => known === day)) return null;
    selected.push(day as DayOfWeek);
  }
  if (
    typeof record["id"] !== "string" ||
    typeof record["shiftName"] !== "string" ||
    typeof record["plannedStartTime"] !== "string" ||
    typeof record["expectedDurationMinutes"] !== "number" ||
    typeof record["effectiveFrom"] !== "string"
  ) {
    return null;
  }
  const effectiveTo = record["effectiveTo"];
  if (effectiveTo !== null && typeof effectiveTo !== "string") return null;
  return {
    id: record["id"],
    shiftName: record["shiftName"],
    days: selected,
    plannedStartTime: record["plannedStartTime"],
    expectedDurationMinutes: record["expectedDurationMinutes"],
    effectiveFrom: record["effectiveFrom"],
    effectiveTo,
  };
}
