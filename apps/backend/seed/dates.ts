const ADELAIDE = "Australia/Adelaide";

export function adelaideParts(date: Date): { year: number; month: number; day: number; weekday: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: ADELAIDE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    weekday: read("weekday").toUpperCase(),
    hour: Number(read("hour")),
    minute: Number(read("minute")),
  };
}

export function adelaideDateIso(date: Date): string {
  const parts = adelaideParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function dateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function clock(hour: number, minute: number): Date {
  return new Date(Date.UTC(1970, 0, 1, hour, minute, 0));
}

/** Convert an Adelaide local civil time to UTC, including daylight saving. */
export function adelaideLocalToUtc(isoDate: string, hour: number, minute: number): Date {
  const guess = new Date(`${isoDate}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+09:30`);
  const shown = adelaideParts(guess);
  const wanted = hour * 60 + minute;
  const actual = shown.hour * 60 + shown.minute;
  return new Date(guess.getTime() + (wanted - actual) * 60_000);
}

export function monthsAgo(reference: Date, months: number): Date {
  const copy = new Date(reference.getTime());
  copy.setUTCMonth(copy.getUTCMonth() - months);
  return copy;
}
