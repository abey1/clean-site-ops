import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AlertCircle, Calendar, Check, CheckCircle2, Clock, Loader2, Pencil, Timer, X } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";
import {
  durationTextToMinutes,
  formatAustralianDate,
  formatDurationHours,
  parseAustralianDate,
} from "./shift-display";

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
type DurationUnit = "minutes" | "hours";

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

type FieldErrors = {
  shiftName?: string;
  days?: string;
  plannedStartTime?: string;
  duration?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
};

const UPDATE_ERRORS: Record<UpdateError, string> = {
  details: "Check the shift name, days, start time, duration, and dates. Choose at least one day. A shift can last up to 24 hours.",
  schedule: "That shift cannot be changed.",
  cancelled: "This shift is cancelled.",
  future: "This shift has already ended.",
  session: "This session cannot change a shift. Sign in again.",
  closed: "This business cannot change a shift right now.",
  unavailable: "The shift could not be saved. Try again.",
};

const fieldClassName =
  "h-12 rounded-[10px] border-[#CBD5E1] bg-white text-[15px] text-[#0F172A] focus-visible:border-[#009E60] focus-visible:ring-[#009E60]/25";

export function UpdateShift({
  sessionId,
  membershipId,
  siteName,
  shift,
  onUpdated,
  onCancel,
  startOpen = false,
}: {
  sessionId: string;
  membershipId: string;
  siteName: string;
  shift: EditableShift;
  onUpdated: (shift: EditableShift) => void;
  onCancel?: () => void;
  startOpen?: boolean;
}) {
  const formId = useId();
  const [open, setOpen] = useState(startOpen);
  const [shiftName, setShiftName] = useState(shift.shiftName);
  const [selectedDays, setSelectedDays] = useState<DayOfWeek[]>(shift.days);
  const [plannedStartTime, setPlannedStartTime] = useState(shift.plannedStartTime);
  const [durationUnit, setDurationUnit] = useState<DurationUnit>("minutes");
  const [durationMinutes, setDurationMinutes] = useState<number | null>(shift.expectedDurationMinutes);
  const [durationText, setDurationText] = useState(String(shift.expectedDurationMinutes));
  const [effectiveFromText, setEffectiveFromText] = useState(formatAustralianDate(shift.effectiveFrom));
  const [effectiveToText, setEffectiveToText] = useState(
    shift.effectiveTo === null ? "" : formatAustralianDate(shift.effectiveTo),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<UpdateError | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : UPDATE_ERRORS[error];

  function resetFromShift() {
    setShiftName(shift.shiftName);
    setSelectedDays(shift.days);
    setPlannedStartTime(shift.plannedStartTime);
    setDurationUnit("minutes");
    setDurationMinutes(shift.expectedDurationMinutes);
    setDurationText(String(shift.expectedDurationMinutes));
    setEffectiveFromText(formatAustralianDate(shift.effectiveFrom));
    setEffectiveToText(shift.effectiveTo === null ? "" : formatAustralianDate(shift.effectiveTo));
    setError(null);
    setFieldErrors({});
  }

  function closeEditor() {
    if (submitting) return;
    resetFromShift();
    setOpen(false);
    onCancel?.();
  }

  function changeDurationText(next: string) {
    setDurationText(next);
    setDurationMinutes(durationTextToMinutes(next, durationUnit));
    setFieldErrors((current) => withoutFieldError(current, "duration"));
    setError(null);
  }

  function changeDurationUnit(next: DurationUnit) {
    if (next === durationUnit) return;
    if (durationText.trim() === "") {
      setDurationUnit(next);
      setDurationMinutes(null);
      return;
    }
    const parsed = durationTextToMinutes(durationText, durationUnit);
    if (parsed === null) {
      setFieldErrors((current) => ({
        ...current,
        duration: "Enter a duration that converts to a whole number of minutes.",
      }));
      return;
    }
    setDurationMinutes(parsed);
    setDurationUnit(next);
    setDurationText(formatDuration(parsed, next));
    setFieldErrors((current) => withoutFieldError(current, "duration"));
  }

  function validate(): { minutes: number; effectiveFrom: string; effectiveTo: string | null } | null {
    const nextErrors: FieldErrors = {};
    const trimmedName = shiftName.trim();
    if (trimmedName.length < 1 || trimmedName.length > 100) {
      nextErrors.shiftName = "Enter a shift name of up to 100 characters.";
    }
    if (selectedDays.length === 0) {
      nextErrors.days = "Choose at least one day.";
    }
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(plannedStartTime)) {
      nextErrors.plannedStartTime = "Enter a start time.";
    }
    const minutes = durationTextToMinutes(durationText, durationUnit);
    if (minutes === null || minutes < 1 || minutes > 1440) {
      nextErrors.duration =
        durationUnit === "hours"
          ? "Enter a duration from 1 minute to 24 hours that converts to whole minutes."
          : "Enter a duration from 1 to 1440 minutes.";
    }
    const effectiveFrom = parseAustralianDate(effectiveFromText);
    if (effectiveFrom === null) {
      nextErrors.effectiveFrom = "Enter the from date as DD/MM/YYYY.";
    }
    let effectiveTo: string | null = null;
    if (effectiveToText.trim() !== "") {
      effectiveTo = parseAustralianDate(effectiveToText);
      if (effectiveTo === null) {
        nextErrors.effectiveTo = "Enter the to date as DD/MM/YYYY, or leave it empty.";
      } else if (effectiveFrom !== null && effectiveTo < effectiveFrom) {
        nextErrors.effectiveTo = "The to date cannot be earlier than the from date.";
      }
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || minutes === null || effectiveFrom === null) {
      setError("details");
      return null;
    }
    return { minutes, effectiveFrom, effectiveTo };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const validated = validate();
    if (validated === null) {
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
      expectedDurationMinutes: validated.minutes,
      effectiveFrom: validated.effectiveFrom,
      effectiveTo: validated.effectiveTo,
    });
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setNote("Shift updated successfully.");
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
          onClick={() => {
            resetFromShift();
            setOpen(true);
          }}
        >
          <Pencil aria-hidden="true" />
          <span>{`Edit ${shift.shiftName}`}</span>
        </Button>
      </div>
    );
  }

  return (
    <form
      className="mt-4 rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:mt-5 sm:p-6"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#009E60] sm:size-14">
          <Pencil aria-hidden="true" className="size-6 sm:size-7" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[22px] font-semibold text-[#0F172A] sm:text-[24px]">Edit shift</h3>
          <p className="mt-1 text-[14px] text-[#64748B] sm:text-[15px]">{`Update the shift details for ${shift.shiftName}.`}</p>
        </div>
      </div>
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert" className="mt-4">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <div className="mt-5 flex flex-col gap-4">
        <div>
          <label htmlFor={`${formId}-name`} className="text-sm font-medium text-[#0F172A]">
            Shift name <span className="text-[#DC2626]">*</span>
          </label>
          <Input
            id={`${formId}-name`}
            className={`mt-1.5 ${fieldClassName}`}
            value={shiftName}
            disabled={submitting}
            maxLength={100}
            aria-required="true"
            aria-invalid={fieldErrors.shiftName !== undefined}
            aria-describedby={fieldErrors.shiftName === undefined ? undefined : `${formId}-name-error`}
            onChange={(event) => {
              setShiftName(event.target.value);
              setFieldErrors((current) => withoutFieldError(current, "shiftName"));
              setError(null);
            }}
          />
          <FieldError id={`${formId}-name-error`} message={fieldErrors.shiftName} />
        </div>
        <fieldset disabled={submitting}>
          <legend className="text-sm font-medium text-[#0F172A]">
            {`Days for ${siteName}`} <span className="text-[#DC2626]">*</span>
          </legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {DAYS.map(([value, label]) => {
              const checked = selectedDays.includes(value);
              return (
                <label key={value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[#0F172A]">
                  <span className="relative inline-flex size-[22px] shrink-0 items-center justify-center">
                    <input
                      type="checkbox"
                      className={`peer size-[22px] appearance-none rounded-[6px] border focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:ring-offset-2 focus-visible:outline-none ${
                        checked ? "border-[#009E60] bg-[#009E60]" : "border-[#94A3B8] bg-white"
                      }`}
                      checked={checked}
                      onChange={() => {
                        setSelectedDays((current) =>
                          current.includes(value) ? current.filter((day) => day !== value) : [...current, value],
                        );
                        setFieldErrors((current) => withoutFieldError(current, "days"));
                        setError(null);
                      }}
                    />
                    {checked ? <Check aria-hidden="true" className="pointer-events-none absolute size-3.5 text-white" /> : null}
                  </span>
                  <span>{label}</span>
                </label>
              );
            })}
          </div>
          <FieldError id={`${formId}-days-error`} message={fieldErrors.days} />
        </fieldset>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <div>
            <div className="flex min-h-8 items-center">
              <label htmlFor={`${formId}-start`} className="text-sm font-medium text-[#0F172A]">
                Start time <span className="text-[#DC2626]">*</span>
              </label>
            </div>
            <div className="relative mt-1.5">
              <Clock aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                id={`${formId}-start`}
                type="time"
                className={`${fieldClassName} pr-12 pl-10 [&::-webkit-calendar-picker-indicator]:hidden`}
                value={plannedStartTime}
                disabled={submitting}
                aria-required="true"
                aria-invalid={fieldErrors.plannedStartTime !== undefined}
                aria-describedby={fieldErrors.plannedStartTime === undefined ? undefined : `${formId}-start-error`}
                onChange={(event) => {
                  setPlannedStartTime(event.target.value);
                  setFieldErrors((current) => withoutFieldError(current, "plannedStartTime"));
                  setError(null);
                }}
              />
              <button
                type="button"
                aria-label="Choose start time"
                disabled={submitting}
                className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:text-[#94A3B8]"
                onClick={() => {
                  const input = document.getElementById(`${formId}-start`);
                  if (!(input instanceof HTMLInputElement)) return;
                  if (typeof input.showPicker === "function") input.showPicker();
                  else input.focus();
                }}
              >
                <Clock aria-hidden="true" className="size-4" />
              </button>
            </div>
            <FieldError id={`${formId}-start-error`} message={fieldErrors.plannedStartTime} />
          </div>
          <div>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
              <label htmlFor={`${formId}-duration`} className="text-sm font-medium text-[#0F172A]">
                Duration <span className="text-[#DC2626]">*</span>
              </label>
              <div
                role="radiogroup"
                aria-label="Duration unit"
                className="inline-flex h-8 w-[196px] rounded-[10px] border border-[#CBD5E1] bg-white p-0.5"
                onKeyDown={(event) => moveDurationUnit(event, durationUnit, changeDurationUnit)}
              >
                <DurationUnitButton
                  label="Minutes"
                  selected={durationUnit === "minutes"}
                  disabled={submitting}
                  onSelect={() => changeDurationUnit("minutes")}
                />
                <DurationUnitButton
                  label="Hours"
                  selected={durationUnit === "hours"}
                  disabled={submitting}
                  onSelect={() => changeDurationUnit("hours")}
                />
              </div>
            </div>
            <div className="relative mt-1.5">
              <Timer aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                id={`${formId}-duration`}
                inputMode={durationUnit === "hours" ? "decimal" : "numeric"}
                className={`${fieldClassName} pl-10`}
                value={durationText}
                disabled={submitting}
                aria-required="true"
                aria-invalid={fieldErrors.duration !== undefined}
                aria-describedby={fieldErrors.duration === undefined ? undefined : `${formId}-duration-error`}
                onChange={(event) => changeDurationText(event.target.value)}
              />
            </div>
            <FieldError id={`${formId}-duration-error`} message={fieldErrors.duration} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <AustralianDateField
            id={`${formId}-from`}
            label="From date"
            required
            value={effectiveFromText}
            disabled={submitting}
            error={fieldErrors.effectiveFrom}
            onChange={(next) => {
              setEffectiveFromText(next);
              setFieldErrors((current) => withoutFieldError(current, "effectiveFrom"));
              setError(null);
            }}
          />
          <AustralianDateField
            id={`${formId}-to`}
            label="To date"
            optional
            value={effectiveToText}
            disabled={submitting}
            error={fieldErrors.effectiveTo}
            placeholder="No end date"
            clearable
            onChange={(next) => {
              setEffectiveToText(next);
              setFieldErrors((current) => withoutFieldError(current, "effectiveTo"));
              setError(null);
            }}
          />
        </div>
      </div>
      <div className="mt-5 border-t border-[#E2E8F0] pt-4">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="inline-flex h-12 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-6 text-[15px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
            disabled={submitting}
            onClick={closeEditor}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-6 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
            disabled={submitting}
          >
            {submitting ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : <Check aria-hidden="true" className="size-5" />}
            <span>{submitting ? "Saving shift…" : "Save shift"}</span>
          </button>
        </div>
      </div>
    </form>
  );
}

function withoutFieldError(errors: FieldErrors, field: keyof FieldErrors): FieldErrors {
  const next = { ...errors };
  delete next[field];
  return next;
}

function formatDuration(minutes: number | null, unit: DurationUnit): string {
  if (minutes === null) return "";
  return unit === "minutes" ? String(minutes) : formatDurationHours(minutes);
}

function DurationUnitButton({
  label,
  selected,
  disabled,
  onSelect,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      className={`h-full flex-1 rounded-[8px] text-[13px] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${
        selected ? "bg-[#009E60] font-semibold text-white" : "bg-white font-medium text-[#334155] hover:bg-[#F1F5F9]"
      }`}
      onClick={onSelect}
    >
      {label}
    </button>
  );
}

function moveDurationUnit(
  event: KeyboardEvent<HTMLDivElement>,
  current: DurationUnit,
  change: (unit: DurationUnit) => void,
) {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    return;
  }
  event.preventDefault();
  change(current === "minutes" ? "hours" : "minutes");
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-[13px] text-[#DC2626]">
      {message}
    </p>
  );
}

function AustralianDateField({
  id,
  label,
  required = false,
  optional = false,
  value,
  disabled,
  error,
  placeholder,
  clearable = false,
  onChange,
}: {
  id: string;
  label: string;
  required?: boolean;
  optional?: boolean;
  value: string;
  disabled: boolean;
  error: string | undefined;
  placeholder?: string;
  clearable?: boolean;
  onChange: (value: string) => void;
}) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const iso = parseAustralianDate(value) ?? "";
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-[#0F172A]">
        {label}
        {required ? <span className="text-[#DC2626]"> *</span> : null}
        {optional ? <span className="font-normal text-[#64748B]"> (optional)</span> : null}
      </label>
      <div className="relative mt-1.5">
        <Calendar aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder ?? "DD/MM/YYYY"}
          className={`${fieldClassName} pl-11 ${clearable && value !== "" ? "pr-20" : "pr-12"} ${error === undefined ? "" : "border-[#DC2626] bg-[#FEF2F2]"}`}
          value={value}
          disabled={disabled}
          aria-required={required}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0 opacity-0"
          value={iso}
          disabled={disabled}
          onChange={(event) => {
            onChange(event.target.value === "" ? "" : formatAustralianDate(event.target.value));
          }}
        />
        {clearable && value !== "" ? (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            disabled={disabled}
            className="absolute top-1/2 right-11 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
            onClick={() => onChange("")}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={`Choose ${label.toLowerCase()}`}
          disabled={disabled}
          className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:text-[#94A3B8]"
          onClick={() => {
            const picker = pickerRef.current;
            if (picker === null) return;
            if (typeof picker.showPicker === "function") picker.showPicker();
            else picker.click();
          }}
        >
          <Calendar aria-hidden="true" className="size-4" />
        </button>
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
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
