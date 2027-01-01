export type DayOfWeek = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";

export type UpcomingAssignment = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  timezone: string;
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

export type UpcomingShift = {
  assignmentId: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  shiftName: string;
  dateLabel: string;
  startLabel: string;
  finishLabel: string;
  durationMinutes: number;
};

const WEEKDAYS: DayOfWeek[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

/** Next eligible shift after now, using each site's timezone and scheduled weekdays. */
export function nextEligibleShift(assignments: UpcomingAssignment[], now: Date): UpcomingShift | null {
  let best: { at: number; shift: UpcomingShift } | null = null;
  for (const assignment of assignments) {
    if (assignment.assignmentStatus !== "ACTIVE" || assignment.scheduleStatus !== "ACTIVE") continue;
    for (let offset = 0; offset < 14; offset += 1) {
      const day = addCalendarDays(now, assignment.timezone, offset);
      if (day.date < assignment.startDate || day.date < assignment.effectiveFrom) continue;
      if (assignment.endDate !== null && day.date > assignment.endDate) continue;
      if (assignment.effectiveTo !== null && day.date > assignment.effectiveTo) continue;
      if (!assignment.days.includes(day.weekday)) continue;
      const startMinutes = parseClock(assignment.plannedStartTime);
      if (offset === 0 && startMinutes !== null && day.minutesNow >= startMinutes + assignment.expectedDurationMinutes) {
        continue;
      }
      const at = day.utcGuess + (startMinutes ?? 0) * 60_000;
      if (best !== null && at >= best.at) continue;
      const finishMinutes = startMinutes === null ? null : startMinutes + assignment.expectedDurationMinutes;
      best = {
        at,
        shift: {
          assignmentId: assignment.id,
          siteId: assignment.siteId,
          siteName: assignment.siteName,
          siteCode: assignment.siteCode,
          shiftName: assignment.shiftName,
          dateLabel: day.label,
          startLabel: startMinutes === null ? "Time not set" : formatMinutes(startMinutes),
          finishLabel: finishMinutes === null
            ? "Time not set"
            : `${formatMinutes(finishMinutes)}${finishMinutes >= 24 * 60 ? " next day" : ""}`,
          durationMinutes: assignment.expectedDurationMinutes,
        },
      };
      break;
    }
  }
  return best?.shift ?? null;
}

function addCalendarDays(now: Date, timezone: string, offset: number): {
  date: string;
  weekday: DayOfWeek;
  label: string;
  minutesNow: number;
  utcGuess: number;
} {
  const today = zonedParts(now, timezone);
  const utcGuess = Date.UTC(today.year, today.month - 1, today.day + offset, 12, 0, 0);
  const parts = zonedParts(new Date(utcGuess), timezone);
  const weekday = WEEKDAYS[new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()] ?? "MONDAY";
  return {
    date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`,
    weekday,
    label: new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: timezone }).format(new Date(utcGuess)),
    minutesNow: offset === 0 ? today.hour * 60 + today.minute : -1,
    utcGuess,
  };
}

function zonedParts(now: Date, timezone: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: string) => Number(formatted.find((part) => part.type === type)?.value ?? "0");
  return { year: read("year"), month: read("month"), day: read("day"), hour: read("hour"), minute: read("minute") };
}

function parseClock(value: string | null): number | null {
  if (value === null) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (match === null) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutes(total: number): string {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  const suffix = hours >= 12 ? "pm" : "am";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${pad(minutes)} ${suffix}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
