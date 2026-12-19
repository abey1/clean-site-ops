import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AlertCircle, Calendar, Check, Clock, Loader2, Pencil, Plus, Timer, X } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import {
  durationTextToMinutes,
  formatAustralianDate,
  formatDurationHours,
  parseAustralianDate,
  type ShiftDay,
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

type DurationUnit = "minutes" | "hours";

export type ShiftFormValues = {
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
};

export type ShiftFormInitial = {
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string;
  expectedDurationMinutes: number | null;
  effectiveFrom: string;
  effectiveTo: string | null;
};

type FieldErrors = {
  shiftName?: string;
  days?: string;
  plannedStartTime?: string;
  duration?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
};

const fieldClassName =
  "h-12 rounded-[10px] border-[#CBD5E1] bg-white text-[15px] text-[#0F172A] placeholder:text-[#94A3B8] focus-visible:border-[#009E60] focus-visible:ring-[#009E60]/25";

const DETAILS_MESSAGE =
  "Check the shift name, days, start time, duration, and dates. Choose at least one day. A shift can last up to 24 hours.";

export function ShiftForm({
  mode,
  siteName,
  descriptionName,
  initial,
  submitting,
  banner,
  submitLabel,
  submittingLabel,
  durationPlaceholder,
  onSubmit,
  onCancel,
  onDirty,
}: {
  mode: "create" | "edit";
  siteName: string;
  descriptionName?: string;
  initial: ShiftFormInitial;
  submitting: boolean;
  banner: string | null;
  submitLabel: string;
  submittingLabel: string;
  durationPlaceholder?: string;
  onSubmit: (values: ShiftFormValues) => void;
  onCancel: () => void;
  onDirty: () => void;
}) {
  const formId = useId();
  const [shiftName, setShiftName] = useState(initial.shiftName);
  const [selectedDays, setSelectedDays] = useState<ShiftDay[]>(initial.days);
  const [plannedStartTime, setPlannedStartTime] = useState(initial.plannedStartTime);
  const [durationUnit, setDurationUnit] = useState<DurationUnit>("minutes");
  const [durationText, setDurationText] = useState(
    initial.expectedDurationMinutes === null ? "" : String(initial.expectedDurationMinutes),
  );
  const [effectiveFromText, setEffectiveFromText] = useState(
    initial.effectiveFrom === "" ? "" : formatAustralianDate(initial.effectiveFrom),
  );
  const [effectiveToText, setEffectiveToText] = useState(
    initial.effectiveTo === null ? "" : formatAustralianDate(initial.effectiveTo),
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [detailsError, setDetailsError] = useState(false);
  const errorMessage = detailsError ? DETAILS_MESSAGE : banner;
  const heading = mode === "create" ? "Add shift" : "Edit shift";
  const description =
    mode === "create"
      ? "Create a new shift for this site."
      : `Update the shift details for ${descriptionName ?? initial.shiftName}.`;

  function markDirty() {
    setDetailsError(false);
    onDirty();
  }

  function changeDurationText(next: string) {
    setDurationText(next);
    setFieldErrors((current) => withoutFieldError(current, "duration"));
    markDirty();
  }

  function changeDurationUnit(next: DurationUnit) {
    if (next === durationUnit) return;
    if (durationText.trim() === "") {
      setDurationUnit(next);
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
    setDurationUnit(next);
    setDurationText(formatDuration(parsed, next));
    setFieldErrors((current) => withoutFieldError(current, "duration"));
    markDirty();
  }

  function validate(): ShiftFormValues | null {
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
      setDetailsError(true);
      return null;
    }
    return {
      shiftName: trimmedName,
      days: selectedDays,
      plannedStartTime,
      expectedDurationMinutes: minutes,
      effectiveFrom,
      effectiveTo,
    };
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const validated = validate();
    if (validated === null) return;
    setDetailsError(false);
    onSubmit(validated);
  }

  return (
    <form
      className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6"
      noValidate
      onSubmit={submit}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#009E60] sm:size-14">
          {mode === "create" ? (
            <Plus aria-hidden="true" className="size-6 sm:size-7" />
          ) : (
            <Pencil aria-hidden="true" className="size-6 sm:size-7" />
          )}
        </span>
        <div className="min-w-0">
          <h3 className="text-[22px] font-semibold text-[#0F172A] sm:text-[24px]">{heading}</h3>
          <p className="mt-1 text-[14px] text-[#64748B] sm:text-[15px]">{description}</p>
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
            {...(mode === "create" ? { placeholder: "Enter shift name (e.g. Morning)" } : {})}
            value={shiftName}
            disabled={submitting}
            maxLength={100}
            aria-required="true"
            aria-invalid={fieldErrors.shiftName !== undefined}
            aria-describedby={fieldErrors.shiftName === undefined ? undefined : `${formId}-name-error`}
            onChange={(event) => {
              setShiftName(event.target.value);
              setFieldErrors((current) => withoutFieldError(current, "shiftName"));
              markDirty();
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
                        markDirty();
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
                  markDirty();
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
                {...(durationPlaceholder === undefined ? {} : { placeholder: durationPlaceholder })}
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
              markDirty();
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
              markDirty();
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
            onClick={() => {
              if (!submitting) onCancel();
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-6 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
            disabled={submitting}
          >
            {submitting ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : <Check aria-hidden="true" className="size-5" />}
            <span>{submitting ? submittingLabel : submitLabel}</span>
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
