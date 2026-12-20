import { shell } from "../../shell";
import type { UpcomingAssignment } from "./next-shift";

export type CheckInError = "label" | "assignment" | "open" | "session" | "closed" | "unavailable" | "choice";

export type CheckInChoice = {
  id: string;
  shiftName: string;
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
};

export type OpenAttendance = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  timezone: string;
  shiftName: string | null;
  checkedInAt: string;
  expectedFinishAt: string;
  expectedDurationMinutes: number;
};

export type CompletedAttendance = {
  id: string;
  siteName: string;
  siteCode: string;
  shiftName: string | null;
  checkedInAt: string;
  checkedOutAt: string;
  expectedDurationMinutes: number;
  recordedDurationMinutes: number;
};

export type HistoryRow = OpenAttendance & {
  checkedOutAt: string | null;
  recordedDurationMinutes: number | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};

export const CHECK_IN_ERRORS: Record<Exclude<CheckInError, "choice">, string> = {
  label: "That site code cannot be used to check in.",
  assignment: "You do not have a shift at that site.",
  open: "You are already checked in at another site.",
  session: "This session cannot check in. Sign in again.",
  closed: "This business cannot check you in right now.",
  unavailable: "Check-in could not be saved. A connection is required. Try again.",
};

export async function requestCheckIn(
  sessionId: string,
  membershipId: string,
  token: string,
  assignmentId?: string,
): Promise<{ attendance: Omit<OpenAttendance, "timezone"> } | { error: CheckInError; assignments?: CheckInChoice[] }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, token, assignmentId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: {
    outcome?: unknown;
    attendance?: Record<string, unknown>;
    error?: unknown;
    assignments?: unknown;
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "checked-in" && payload.attendance !== undefined) {
    const attendance = readOpenAttendance(payload.attendance);
    if (attendance !== null) return { attendance };
  }
  if (payload.error === "choice" && Array.isArray(payload.assignments)) {
    const assignments = payload.assignments.flatMap((item) => {
      const choice = readChoice(item);
      return choice === null ? [] : [choice];
    });
    if (assignments.length > 1) return { error: "choice", assignments };
  }
  if (payload.error === "label" || payload.error === "assignment" || payload.error === "open" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

export async function requestCheckOut(
  sessionId: string,
  membershipId: string,
): Promise<{ attendance: CompletedAttendance } | { error: "none" | "session" | "closed" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/check-out`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; attendance?: Record<string, unknown>; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "checked-out" && payload.attendance !== undefined) {
    const attendance = readCompleted(payload.attendance);
    if (attendance !== null) return { attendance };
  }
  if (payload.error === "none" || payload.error === "session") return { error: payload.error };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

export async function requestAttendanceHistory(
  sessionId: string,
  membershipId: string,
): Promise<{ attendance: HistoryRow[]; serverNow: string } | { error: "session" | "closed" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/attendance/history`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; attendance?: unknown; serverNow?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.attendance)) {
    const attendance = payload.attendance.flatMap((item) => {
      const row = readHistoryRow(item);
      return row === null ? [] : [row];
    });
    if (attendance.length === payload.attendance.length) {
      return {
        attendance,
        serverNow: typeof payload.serverNow === "string" ? payload.serverNow : new Date().toISOString(),
      };
    }
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

export async function requestAssignedShifts(
  sessionId: string,
  membershipId: string,
): Promise<{ assignments: UpcomingAssignment[] } | { error: "session" | "closed" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; assignments?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.assignments)) {
    const assignments = payload.assignments.flatMap((item) => {
      const assignment = readAssignment(item);
      return assignment === null ? [] : [assignment];
    });
    return { assignments };
  }
  if (payload.error === "session") return { error: "session" };
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

export async function requestAssignedReportCount(sessionId: string, membershipId: string): Promise<number | null> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/reports/assigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; reports?: Array<{ status?: unknown }> };
    if (payload.outcome !== "listed" || !Array.isArray(payload.reports)) return null;
    return payload.reports.filter((report) => report.status !== "RESOLVED" && report.status !== "DISMISSED_INVALID").length;
  } catch {
    return null;
  }
}

export async function requestInspectionActionCount(sessionId: string, membershipId: string): Promise<number | null> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/inspections/assigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; items?: unknown };
    if (payload.outcome !== "listed" || !Array.isArray(payload.items)) return null;
    return payload.items.length;
  } catch {
    return null;
  }
}

function readOpenAttendance(value: Record<string, unknown>): Omit<OpenAttendance, "timezone"> | null {
  if (
    typeof value.id !== "string" ||
    typeof value.siteName !== "string" ||
    typeof value.shiftName !== "string" ||
    typeof value.checkedInAt !== "string" ||
    typeof value.expectedDurationMinutes !== "number" ||
    typeof value.expectedFinishAt !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    siteId: typeof value.siteId === "string" ? value.siteId : "",
    siteName: value.siteName,
    siteCode: typeof value.siteCode === "string" ? value.siteCode : "",
    shiftName: value.shiftName,
    checkedInAt: value.checkedInAt,
    expectedFinishAt: value.expectedFinishAt,
    expectedDurationMinutes: value.expectedDurationMinutes,
  };
}

function readCompleted(value: Record<string, unknown>): CompletedAttendance | null {
  if (
    typeof value.id !== "string" ||
    typeof value.siteName !== "string" ||
    typeof value.checkedOutAt !== "string" ||
    typeof value.recordedDurationMinutes !== "number"
  ) {
    return null;
  }
  return {
    id: value.id,
    siteName: value.siteName,
    siteCode: typeof value.siteCode === "string" ? value.siteCode : "",
    shiftName: typeof value.shiftName === "string" ? value.shiftName : null,
    checkedInAt: typeof value.checkedInAt === "string" ? value.checkedInAt : value.checkedOutAt,
    checkedOutAt: value.checkedOutAt,
    expectedDurationMinutes: typeof value.expectedDurationMinutes === "number" ? value.expectedDurationMinutes : 0,
    recordedDurationMinutes: value.recordedDurationMinutes,
  };
}

function readHistoryRow(value: unknown): HistoryRow | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== "string" ||
    typeof row.siteName !== "string" ||
    (row.shiftName !== null && typeof row.shiftName !== "string") ||
    typeof row.checkedInAt !== "string" ||
    (row.checkedOutAt !== null && typeof row.checkedOutAt !== "string") ||
    typeof row.expectedDurationMinutes !== "number" ||
    (row.recordedDurationMinutes !== null && typeof row.recordedDurationMinutes !== "number") ||
    (row.attendanceStatus !== "CHECKED_IN" && row.attendanceStatus !== "CHECKED_OUT")
  ) {
    return null;
  }
  return {
    id: row.id,
    siteId: typeof row.siteId === "string" ? row.siteId : "",
    siteName: row.siteName,
    siteCode: typeof row.siteCode === "string" ? row.siteCode : "",
    timezone: typeof row.timezone === "string" ? row.timezone : "Australia/Adelaide",
    shiftName: row.shiftName,
    checkedInAt: row.checkedInAt,
    expectedFinishAt: typeof row.expectedFinishAt === "string" ? row.expectedFinishAt : row.checkedInAt,
    expectedDurationMinutes: row.expectedDurationMinutes,
    checkedOutAt: row.checkedOutAt,
    recordedDurationMinutes: row.recordedDurationMinutes,
    attendanceStatus: row.attendanceStatus,
  };
}

function readChoice(value: unknown): CheckInChoice | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.shiftName !== "string" || typeof row.expectedDurationMinutes !== "number") {
    return null;
  }
  return {
    id: row.id,
    shiftName: row.shiftName,
    plannedStartTime: typeof row.plannedStartTime === "string" ? row.plannedStartTime : null,
    expectedDurationMinutes: row.expectedDurationMinutes,
  };
}

function readAssignment(value: unknown): UpcomingAssignment | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const days = Array.isArray(row.days) ? row.days.filter((day): day is UpcomingAssignment["days"][number] => typeof day === "string") : null;
  if (
    typeof row.id !== "string" ||
    typeof row.siteName !== "string" ||
    typeof row.shiftName !== "string" ||
    days === null ||
    (row.plannedStartTime !== null && typeof row.plannedStartTime !== "string") ||
    typeof row.expectedDurationMinutes !== "number" ||
    typeof row.effectiveFrom !== "string" ||
    (row.effectiveTo !== null && typeof row.effectiveTo !== "string") ||
    typeof row.startDate !== "string" ||
    (row.endDate !== null && typeof row.endDate !== "string") ||
    (row.scheduleStatus !== "ACTIVE" && row.scheduleStatus !== "PAUSED" && row.scheduleStatus !== "CANCELLED") ||
    (row.assignmentStatus !== "ACTIVE" && row.assignmentStatus !== "PAUSED" && row.assignmentStatus !== "ENDED")
  ) {
    return null;
  }
  return {
    id: row.id,
    siteId: typeof row.siteId === "string" ? row.siteId : "",
    siteName: row.siteName,
    siteCode: typeof row.siteCode === "string" ? row.siteCode : "",
    timezone: typeof row.timezone === "string" ? row.timezone : "Australia/Adelaide",
    shiftName: row.shiftName,
    days,
    plannedStartTime: row.plannedStartTime,
    expectedDurationMinutes: row.expectedDurationMinutes,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: row.effectiveTo,
    scheduleStatus: row.scheduleStatus,
    startDate: row.startDate,
    endDate: row.endDate,
    assignmentStatus: row.assignmentStatus,
  };
}
