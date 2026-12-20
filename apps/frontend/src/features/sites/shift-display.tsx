import { Check, Search, User, X } from "lucide-react";

import { Input } from "@/components/ui/input";

export type ShiftDay = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";

export const DAY_ORDER: ShiftDay[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

export const DAY_SHORT: Record<ShiftDay, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};

export function orderedDayLabels(days: ShiftDay[]): string {
  return DAY_ORDER.filter((day) => days.includes(day))
    .map((day) => DAY_SHORT[day])
    .join(", ");
}

export function cleanerInitials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter((part) => part !== "");
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  if (parts.length === 1 && parts[0] !== undefined) return parts[0].slice(0, 2).toUpperCase();
  return (email.trim()[0] ?? "?").toUpperCase();
}

export function cleanerDisplayName(name: string, email: string): string {
  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  if (trimmedName === "" || trimmedName.toLowerCase() === trimmedEmail.toLowerCase()) {
    return trimmedEmail === "" ? "None" : trimmedEmail;
  }
  return trimmedEmail === "" ? trimmedName : `${trimmedName} · ${trimmedEmail}`;
}

export function CleanerAvatar({ name, email, size }: { name: string; email: string; size: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#C7D2FE] font-medium text-[#4338CA]"
      style={{ width: size, height: size, fontSize: size >= 40 ? 14 : 12 }}
    >
      {cleanerInitials(name, email)}
    </span>
  );
}

export function UnassignedAvatar({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B]"
      style={{ width: size, height: size }}
    >
      <User aria-hidden="true" className="size-4" />
    </span>
  );
}

export function scheduleSummary(shiftName: string, days: string, start: string | null, duration: number): string {
  if (start === null) return `${shiftName} shift · ${days || "—"} · ${duration} minutes`;
  const end = endTime(start, duration);
  return `${shiftName} shift · ${days || "—"} · ${start} – ${end} (${duration} minutes)`;
}

export function endTime(start: string, duration: number): string {
  const [hourText, minuteText] = start.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return start;
  const total = hour * 60 + minute + duration;
  const endHour = Math.floor(total / 60) % 24;
  const endMinute = total % 60;
  const clock = `${String(endHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")}`;
  return total >= 24 * 60 ? `${clock} next day` : clock;
}

export function formatAustralianDate(value: string): string {
  const [year, month, day] = value.split("-");
  if (year === undefined || month === undefined || day === undefined) return value;
  return `${day}/${month}/${year}`;
}

export function parseAustralianDate(value: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (match === null) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return iso;
}

export function formatDurationHours(minutes: number): string {
  const whole = Math.trunc(minutes / 60);
  const remainder = Math.abs(minutes % 60);
  if (remainder === 0) return String(whole);
  for (let digits = 1; digits <= 12; digits += 1) {
    const text = (minutes / 60).toFixed(digits).replace(/0+$/, "").replace(/\.$/, "");
    const restored = Number(text) * 60;
    if (Math.round(restored) === minutes && Math.abs(restored - minutes) < 1e-6) return text;
  }
  return String(minutes / 60);
}

export function durationTextToMinutes(text: string, unit: "minutes" | "hours"): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (unit === "minutes") {
    if (!/^\d+$/.test(trimmed)) return null;
    const minutes = Number(trimmed);
    return Number.isInteger(minutes) ? minutes : null;
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const hours = Number(trimmed);
  if (!Number.isFinite(hours)) return null;
  const minutes = hours * 60;
  const rounded = Math.round(minutes);
  if (Math.abs(minutes - rounded) > 1e-6) return null;
  return rounded;
}

export function formatShiftPeriod(effectiveFrom: string, effectiveTo: string | null): string {
  const start = formatAustralianDate(effectiveFrom);
  return effectiveTo === null ? `Period: ${start}` : `Period: ${start} – ${formatAustralianDate(effectiveTo)}`;
}

export function ShiftStatusPill({ status }: { status: "ACTIVE" | "PAUSED" | "CANCELLED" }) {
  if (status === "ACTIVE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[13px] font-medium text-[#008A45]">
        <span className="inline-flex size-4 items-center justify-center rounded-full bg-[#008A45] text-white">
          <Check aria-hidden="true" className="size-3" />
        </span>
        Active
      </span>
    );
  }
  if (status === "PAUSED") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[13px] font-medium text-[#475569]">
        Paused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[13px] font-medium text-[#475569]">
      Cancelled
    </span>
  );
}

export function todayInTimeZone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function ShiftSearchInput({
  label,
  placeholder,
  value,
  onChange,
  inputClassName,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  inputClassName?: string;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <Input
        aria-label={label}
        className={
          inputClassName === undefined
            ? "h-12 rounded-[10px] border-[#E2E8F0] bg-white pr-10 pl-9 text-[15px] placeholder:text-slate-400"
            : `h-12 rounded-[10px] border-[#E2E8F0] bg-white pr-10 pl-9 text-[15px] placeholder:text-slate-400 ${inputClassName}`
        }
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value !== "" ? (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
          onClick={() => onChange("")}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export const iconActionClassName =
  "inline-flex size-9 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:border-[#E2E8F0] disabled:bg-[#F8FAFC] disabled:text-[#94A3B8] disabled:hover:bg-[#F8FAFC]";
