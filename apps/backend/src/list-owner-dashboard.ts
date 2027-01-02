import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER"] as const;
const openSupply = ["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED"] as const;
const pendingApproval = ["SUBMITTED", "UNDER_REVIEW"] as const;
const openReports = ["RECEIVED", "IN_PROGRESS"] as const;
const weekdays = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;

type DayOfWeek = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";

export type OwnerDashboardActivity = {
  id: string;
  title: string;
  detail: string;
  at: string;
  section: "attendance" | "supplies" | "employees" | "equipment" | "inspections" | "reports" | "sites" | "audit";
};

export type OwnerDashboard =
  | {
      outcome: "listed";
      timezone: string;
      serverNow: string;
      pendingApprovals: number;
      overview: {
        sites: { total: number; active: number; inactive: number; draft: number };
        staff: { total: number; supervisors: number; cleaners: number; receptionists: number; owners: number };
        activeShiftsToday: number;
        currentlyWorking: number;
        supplyRequestsOpen: number;
        equipmentFaults: { total: number; high: number; medium: number; low: number };
        inspectionsOpen: number;
        attendanceCompliancePercent: number | null;
      };
      attention: {
        supplyPending: number;
        faultsOpen: number;
        inspectionsOpen: number;
        reportsOpen: number;
        unassignedShifts: number;
        pendingInvitations: number;
      };
      workforce: Array<{
        id: string;
        cleanerName: string;
        cleanerEmail: string;
        siteName: string;
        checkedInAt: string;
        expectedFinishAt: string;
        expectedDurationMinutes: number;
        attendanceStatus: "CHECKED_IN";
      }>;
      sites: Array<{
        siteId: string;
        siteName: string;
        cleanerCount: number;
        supervisorCount: number;
        performance: "on_track" | "needs_attention" | "critical";
      }>;
      weeklyAttendance: {
        days: Array<{ date: string; label: string; completed: number; missedOrLate: number; onTimeCompleted: number }>;
        completed: number;
        missedOrLate: number;
        completionPercent: number | null;
      };
      activity: OwnerDashboardActivity[];
    }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/** Owner home counts, live attendance, site performance, and recent events. */
export async function listOwnerDashboard(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<OwnerDashboard> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRoles);
  if ("error" in opened) return opened;
  let blocked: OwnerDashboard | null = null;
  const listed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if ("error" in gate) {
      blocked = { error: gate.error };
      return null;
    }
    return readDashboard(tx, opened.businessId, gate.timezone, now);
  });
  if (listed === null) return blocked ?? { error: "business" };
  return listed;
}

async function readDashboard(
  tx: Prisma.TransactionClient,
  businessId: string,
  timezone: string,
  now: Date,
): Promise<Extract<OwnerDashboard, { outcome: "listed" }>> {
  const today = zonedDay(timezone, now);
  const weekDays = lastSevenDays(timezone, now);
  const weekStart = zonedMidnight(weekDays[0]!.date, timezone);
  const [
    sites,
    roles,
    schedules,
    assignments,
    openAttendance,
    weekAttendance,
    supplyOpen,
    pendingApprovals,
    faults,
    inspectionsOpen,
    reportsOpen,
    pendingInvitations,
    recentAttendance,
    recentSupply,
    recentInvites,
    recentFaults,
    recentInspections,
    recentReports,
    recentSites,
    recentAssignments,
  ] = await Promise.all([
    tx.site.findMany({
      where: { businessId },
      select: { id: true, siteName: true, status: true, supervisorId: true, timezone: true },
      orderBy: { siteName: "asc" },
    }),
    tx.userRole.findMany({
      where: { businessId, deactivatedAt: null },
      select: { role: true },
    }),
    tx.shiftSchedule.findMany({
      where: { site: { businessId } },
      select: {
        id: true,
        siteId: true,
        dayOfWeek: true,
        recurrenceRule: true,
        plannedStartTime: true,
        expectedDurationMinutes: true,
        effectiveFrom: true,
        effectiveTo: true,
        status: true,
      },
    }),
    tx.siteAssignment.findMany({
      where: { shiftSchedule: { site: { businessId } } },
      select: {
        id: true,
        shiftScheduleId: true,
        cleanerUserId: true,
        startDate: true,
        endDate: true,
        assignmentStatus: true,
        shiftSchedule: { select: { siteId: true } },
      },
    }),
    tx.attendance.findMany({
      where: { site: { businessId }, attendanceStatus: "CHECKED_IN" },
      orderBy: [{ checkedInAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        checkedInAt: true,
        expectedFinishAt: true,
        expectedDurationMinutes: true,
        site: { select: { siteName: true } },
        cleaner: { select: { name: true, email: true } },
      },
    }),
    tx.attendance.findMany({
      where: { site: { businessId }, checkedInAt: { gte: weekStart } },
      select: {
        id: true,
        siteAssignmentId: true,
        shiftScheduleId: true,
        checkedInAt: true,
        attendanceStatus: true,
        site: { select: { timezone: true } },
      },
    }),
    tx.supplyRequest.count({ where: { businessId, status: { in: [...openSupply] } } }),
    tx.supplyRequest.count({ where: { businessId, status: { in: [...pendingApproval] } } }),
    tx.equipmentFault.findMany({
      where: { site: { businessId }, status: "PENDING" },
      select: { siteId: true, severity: true },
    }),
    tx.inspection.count({ where: { site: { businessId }, status: { not: "COMPLETED" } } }),
    tx.publicReport.count({ where: { businessId, status: { in: [...openReports] } } }),
    tx.invitation.count({ where: { businessId, status: "PENDING", expiresAt: { gt: now } } }),
    tx.attendance.findMany({
      where: { site: { businessId } },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 12,
      select: {
        id: true,
        checkedInAt: true,
        checkedOutAt: true,
        attendanceStatus: true,
        site: { select: { siteName: true } },
        cleaner: { select: { name: true } },
      },
    }),
    tx.supplyRequest.findMany({
      where: { businessId },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 8,
      select: { id: true, status: true, submittedAt: true, approvedAt: true, site: { select: { siteName: true } } },
    }),
    tx.invitation.findMany({
      where: { businessId },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 8,
      select: { id: true, invitedEmail: true, invitedRole: true, status: true, createdAt: true, acceptedAt: true },
    }),
    tx.equipmentFault.findMany({
      where: { site: { businessId } },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 8,
      select: { id: true, faultTitle: true, status: true, reportedAt: true, completedAt: true, site: { select: { siteName: true } } },
    }),
    tx.inspection.findMany({
      where: { site: { businessId }, status: { in: ["SUBMITTED", "RESPONSE_PENDING", "COMPLETED"] } },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 8,
      select: { id: true, status: true, submittedAt: true, completedAt: true, site: { select: { siteName: true } } },
    }),
    tx.publicReport.findMany({
      where: { businessId },
      orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
      take: 6,
      select: { id: true, submittedAt: true, site: { select: { siteName: true } } },
    }),
    tx.site.findMany({
      where: { businessId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 4,
      select: { id: true, siteName: true, createdAt: true },
    }),
    tx.siteAssignment.findMany({
      where: { shiftSchedule: { site: { businessId } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 6,
      select: {
        id: true,
        createdAt: true,
        cleaner: { select: { name: true } },
        shiftSchedule: { select: { site: { select: { siteName: true } } } },
      },
    }),
  ]);

  const staff = {
    total: roles.length,
    supervisors: roles.filter((row) => row.role === "SUPERVISOR").length,
    cleaners: roles.filter((row) => row.role === "CLEANER").length,
    receptionists: roles.filter((row) => row.role === "RECEPTIONIST").length,
    owners: roles.filter((row) => row.role === "BUSINESS_OWNER").length,
  };
  const siteStatus = {
    total: sites.length,
    active: sites.filter((site) => site.status === "ACTIVE").length,
    inactive: sites.filter((site) => site.status === "INACTIVE").length,
    draft: sites.filter((site) => site.status === "DRAFT").length,
  };
  const faultsBySite = new Map<string, { total: number; high: number }>();
  let high = 0;
  let medium = 0;
  let low = 0;
  for (const fault of faults) {
    const current = faultsBySite.get(fault.siteId) ?? { total: 0, high: 0 };
    current.total += 1;
    if (fault.severity === "HIGH") {
      current.high += 1;
      high += 1;
    } else if (fault.severity === "MEDIUM") medium += 1;
    else if (fault.severity === "LOW") low += 1;
    faultsBySite.set(fault.siteId, current);
  }

  const siteById = new Map(sites.map((site) => [site.id, site]));
  const scheduleById = new Map(schedules.map((schedule) => [schedule.id, schedule]));
  const todaySchedules = schedules.filter((schedule) => occursOn(schedule, today, timezone));
  const unassignedShifts = todaySchedules.filter((schedule) => {
    return !assignments.some((assignment) => assignment.shiftScheduleId === schedule.id && coversDay(assignment, today.date));
  }).length;

  const weekly = weekDays.map((day) => scoreDay(day, schedules, assignments, weekAttendance, siteById, scheduleById, now));
  const completed = weekly.reduce((total, day) => total + day.completed, 0);
  const missedOrLate = weekly.reduce((total, day) => total + day.missedOrLate, 0);
  const missed = weekly.reduce((total, day) => total + day.missed, 0);
  const decided = completed + missed;
  const completionPercent = decided === 0 ? null : Math.round((completed / decided) * 100);

  const supplyBySite = await countBySite(tx, businessId, "supply");
  const inspectionBySite = await countBySite(tx, businessId, "inspection");
  const reportBySite = await countBySite(tx, businessId, "report");
  const cleanersBySite = new Map<string, Set<string>>();
  for (const assignment of assignments) {
    if (assignment.assignmentStatus !== "ACTIVE") continue;
    const set = cleanersBySite.get(assignment.shiftSchedule.siteId) ?? new Set<string>();
    set.add(assignment.cleanerUserId);
    cleanersBySite.set(assignment.shiftSchedule.siteId, set);
  }

  const siteRows = sites.map((site) => {
    const fault = faultsBySite.get(site.id);
    const issues =
      (supplyBySite.get(site.id) ?? 0) +
      (fault?.total ?? 0) +
      (inspectionBySite.get(site.id) ?? 0) +
      (reportBySite.get(site.id) ?? 0) +
      (site.status === "ACTIVE" && site.supervisorId === null ? 1 : 0);
    const performance = (fault?.high ?? 0) > 0 ? "critical" : issues > 0 ? "needs_attention" : "on_track";
    return {
      siteId: site.id,
      siteName: site.siteName,
      cleanerCount: cleanersBySite.get(site.id)?.size ?? 0,
      supervisorCount: site.supervisorId === null ? 0 : 1,
      performance,
    } as const;
  }).sort((left, right) => rank(left.performance) - rank(right.performance) || left.siteName.localeCompare(right.siteName));

  return {
    outcome: "listed",
    timezone,
    serverNow: now.toISOString(),
    pendingApprovals,
    overview: {
      sites: siteStatus,
      staff,
      activeShiftsToday: todaySchedules.length,
      currentlyWorking: openAttendance.length,
      supplyRequestsOpen: supplyOpen,
      equipmentFaults: { total: faults.length, high, medium, low },
      inspectionsOpen,
      attendanceCompliancePercent: completionPercent,
    },
    attention: {
      supplyPending: pendingApprovals,
      faultsOpen: faults.length,
      inspectionsOpen,
      reportsOpen,
      unassignedShifts,
      pendingInvitations,
    },
    workforce: openAttendance.slice(0, 6).map((row) => ({
      id: row.id,
      cleanerName: row.cleaner.name,
      cleanerEmail: row.cleaner.email,
      siteName: row.site.siteName,
      checkedInAt: row.checkedInAt.toISOString(),
      expectedFinishAt: row.expectedFinishAt.toISOString(),
      expectedDurationMinutes: row.expectedDurationMinutes,
      attendanceStatus: "CHECKED_IN",
    })),
    sites: siteRows.slice(0, 4),
    weeklyAttendance: {
      days: weekly.map(({ missed: _missed, ...day }) => day),
      completed,
      missedOrLate,
      completionPercent,
    },
    activity: buildActivity({
      recentAttendance,
      recentSupply,
      recentInvites,
      recentFaults,
      recentInspections,
      recentReports,
      recentSites,
      recentAssignments,
    }),
  };
}

function scoreDay(
  day: { date: string; label: string },
  schedules: Array<{
    id: string;
    siteId: string;
    dayOfWeek: DayOfWeek | null;
    recurrenceRule: string | null;
    plannedStartTime: Date | null;
    expectedDurationMinutes: number;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    status: string;
  }>,
  assignments: Array<{
    id: string;
    shiftScheduleId: string;
    startDate: Date;
    endDate: Date | null;
    assignmentStatus: string;
  }>,
  attendance: Array<{
    siteAssignmentId: string;
    checkedInAt: Date;
    attendanceStatus: string;
    site: { timezone: string };
  }>,
  siteById: Map<string, { timezone: string }>,
  scheduleById: Map<string, { plannedStartTime: Date | null; expectedDurationMinutes: number; siteId: string }>,
  now: Date,
) {
  let completed = 0;
  let late = 0;
  let missed = 0;
  let onTimeCompleted = 0;
  const attended = new Set<string>();
  for (const row of attendance) {
    const zone = row.site.timezone;
    if (zonedDay(zone, row.checkedInAt).date !== day.date) continue;
    attended.add(row.siteAssignmentId);
    const schedule = scheduleById.get(
      assignments.find((assignment) => assignment.id === row.siteAssignmentId)?.shiftScheduleId ?? "",
    );
    const isLate = schedule !== undefined && isLateCheckIn(row.checkedInAt, day.date, schedule.plannedStartTime, zone);
    if (row.attendanceStatus === "CHECKED_OUT") {
      completed += 1;
      if (isLate) late += 1;
      else onTimeCompleted += 1;
    } else if (isLate) {
      late += 1;
    }
  }
  for (const assignment of assignments) {
    if (assignment.assignmentStatus !== "ACTIVE" || !coversDay(assignment, day.date) || attended.has(assignment.id)) continue;
    const schedule = schedules.find((row) => row.id === assignment.shiftScheduleId);
    if (schedule === undefined || !occursOn(schedule, { date: day.date, weekday: weekdayName(day.date) }, siteById.get(schedule.siteId)?.timezone ?? "UTC")) {
      continue;
    }
    const zone = siteById.get(schedule.siteId)?.timezone ?? "UTC";
    if (windowEnded(day.date, schedule.plannedStartTime, schedule.expectedDurationMinutes, zone, now)) missed += 1;
  }
  return {
    date: day.date,
    label: day.label,
    completed,
    missedOrLate: missed + late,
    onTimeCompleted,
    missed,
  };
}

function buildActivity(input: {
  recentAttendance: Array<{
    id: string;
    checkedInAt: Date;
    checkedOutAt: Date | null;
    attendanceStatus: string;
    site: { siteName: string };
    cleaner: { name: string };
  }>;
  recentSupply: Array<{ id: string; status: string; submittedAt: Date; approvedAt: Date | null; site: { siteName: string } }>;
  recentInvites: Array<{
    id: string;
    invitedEmail: string;
    invitedRole: string;
    status: string;
    createdAt: Date;
    acceptedAt: Date | null;
  }>;
  recentFaults: Array<{
    id: string;
    faultTitle: string;
    status: string;
    reportedAt: Date;
    completedAt: Date | null;
    site: { siteName: string };
  }>;
  recentInspections: Array<{
    id: string;
    status: string;
    submittedAt: Date | null;
    completedAt: Date | null;
    site: { siteName: string };
  }>;
  recentReports: Array<{ id: string; submittedAt: Date; site: { siteName: string } }>;
  recentSites: Array<{ id: string; siteName: string; createdAt: Date }>;
  recentAssignments: Array<{
    id: string;
    createdAt: Date;
    cleaner: { name: string };
    shiftSchedule: { site: { siteName: string } };
  }>;
}): OwnerDashboardActivity[] {
  const rows: OwnerDashboardActivity[] = [];
  for (const row of input.recentAttendance) {
    rows.push({
      id: `in-${row.id}`,
      title: "Cleaner checked in",
      detail: `${row.cleaner.name} · ${row.site.siteName}`,
      at: row.checkedInAt.toISOString(),
      section: "attendance",
    });
    if (row.checkedOutAt !== null) {
      rows.push({
        id: `out-${row.id}`,
        title: "Cleaner checked out",
        detail: `${row.cleaner.name} · ${row.site.siteName}`,
        at: row.checkedOutAt.toISOString(),
        section: "attendance",
      });
    }
  }
  for (const row of input.recentSupply) {
    rows.push({
      id: `supply-${row.id}`,
      title: row.status === "APPROVED" ? "Supply request approved" : "Supply request submitted",
      detail: row.site.siteName,
      at: (row.approvedAt ?? row.submittedAt).toISOString(),
      section: "supplies",
    });
  }
  for (const row of input.recentInvites) {
    rows.push({
      id: `invite-${row.id}`,
      title: row.status === "ACCEPTED" ? "Staff invitation accepted" : "Staff invitation sent",
      detail: `${row.invitedEmail} · ${titleCase(row.invitedRole)}`,
      at: (row.acceptedAt ?? row.createdAt).toISOString(),
      section: "employees",
    });
  }
  for (const row of input.recentFaults) {
    rows.push({
      id: `fault-${row.id}`,
      title: row.status === "DONE" ? "Equipment fault resolved" : "Equipment fault reported",
      detail: `${row.faultTitle} · ${row.site.siteName}`,
      at: (row.completedAt ?? row.reportedAt).toISOString(),
      section: "equipment",
    });
  }
  for (const row of input.recentInspections) {
    const at = row.completedAt ?? row.submittedAt;
    if (at === null) continue;
    rows.push({
      id: `inspection-${row.id}`,
      title: row.status === "COMPLETED" ? "Inspection completed" : "Inspection submitted",
      detail: row.site.siteName,
      at: at.toISOString(),
      section: "inspections",
    });
  }
  for (const row of input.recentReports) {
    rows.push({
      id: `report-${row.id}`,
      title: "Cleaning report submitted",
      detail: row.site.siteName,
      at: row.submittedAt.toISOString(),
      section: "reports",
    });
  }
  for (const row of input.recentSites) {
    rows.push({
      id: `site-${row.id}`,
      title: "Site created",
      detail: row.siteName,
      at: row.createdAt.toISOString(),
      section: "sites",
    });
  }
  for (const row of input.recentAssignments) {
    rows.push({
      id: `assign-${row.id}`,
      title: "Cleaner assigned",
      detail: `${row.cleaner.name} · ${row.shiftSchedule.site.siteName}`,
      at: row.createdAt.toISOString(),
      section: "sites",
    });
  }
  return rows.sort((left, right) => right.at.localeCompare(left.at) || left.id.localeCompare(right.id)).slice(0, 6);
}

async function countBySite(
  tx: Prisma.TransactionClient,
  businessId: string,
  kind: "supply" | "inspection" | "report",
): Promise<Map<string, number>> {
  if (kind === "supply") {
    const rows = await tx.supplyRequest.groupBy({
      by: ["siteId"],
      where: { businessId, status: { in: [...openSupply] } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.siteId, row._count._all]));
  }
  if (kind === "inspection") {
    const rows = await tx.inspection.groupBy({
      by: ["siteId"],
      where: { site: { businessId }, status: { not: "COMPLETED" } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.siteId, row._count._all]));
  }
  const rows = await tx.publicReport.groupBy({
    by: ["siteId"],
    where: { businessId, status: { in: [...openReports] } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.siteId, row._count._all]));
}

function occursOn(
  schedule: {
    dayOfWeek: DayOfWeek | null;
    recurrenceRule: string | null;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    status: string;
  },
  day: { date: string; weekday: DayOfWeek },
  _timeZone: string,
): boolean {
  if (schedule.status !== "ACTIVE") return false;
  const from = schedule.effectiveFrom.toISOString().slice(0, 10);
  const to = schedule.effectiveTo === null ? null : schedule.effectiveTo.toISOString().slice(0, 10);
  if (day.date < from || (to !== null && day.date > to)) return false;
  return readDays(schedule.recurrenceRule, schedule.dayOfWeek).includes(day.weekday);
}

function coversDay(assignment: { startDate: Date; endDate: Date | null; assignmentStatus: string }, day: string): boolean {
  if (assignment.assignmentStatus !== "ACTIVE") return false;
  const start = assignment.startDate.toISOString().slice(0, 10);
  const end = assignment.endDate === null ? null : assignment.endDate.toISOString().slice(0, 10);
  return day >= start && (end === null || day <= end);
}

function isLateCheckIn(checkedInAt: Date, day: string, plannedStartTime: Date | null, timeZone: string): boolean {
  if (plannedStartTime === null) return false;
  return checkedInAt.getTime() > zonedDateTime(day, formatTime(plannedStartTime), timeZone).getTime();
}

function windowEnded(day: string, plannedStartTime: Date | null, durationMinutes: number, timeZone: string, now: Date): boolean {
  if (plannedStartTime === null) return now.getTime() >= zonedMidnight(nextDate(day), timeZone).getTime();
  const start = zonedDateTime(day, formatTime(plannedStartTime), timeZone);
  return now.getTime() >= start.getTime() + Math.max(0, durationMinutes) * 60_000;
}

function lastSevenDays(timeZone: string, now: Date): Array<{ date: string; label: string; weekday: DayOfWeek }> {
  const today = zonedDay(timeZone, now);
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = shiftDate(today.date, -offset);
    days.push({ date, label: weekdayShort(date), weekday: weekdayName(date) });
  }
  return days;
}

function zonedDay(timeZone: string, value: Date): { date: string; weekday: DayOfWeek } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  return { date, weekday: weekdayName(date) };
}

function weekdayName(day: string): DayOfWeek {
  const utc = new Date(`${day}T12:00:00.000Z`);
  return weekdays[utc.getUTCDay()] as DayOfWeek;
}

function weekdayShort(day: string): string {
  return new Intl.DateTimeFormat("en-AU", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00.000Z`));
}

function shiftDate(day: string, offset: number): string {
  const utc = new Date(`${day}T12:00:00.000Z`);
  utc.setUTCDate(utc.getUTCDate() + offset);
  return utc.toISOString().slice(0, 10);
}

function nextDate(day: string): string {
  return shiftDate(day, 1);
}

function zonedMidnight(day: string, timeZone: string): Date {
  return zonedDateTime(day, "00:00", timeZone);
}

function zonedDateTime(day: string, time: string, timeZone: string): Date {
  const utcGuess = new Date(`${day}T${time}:00.000Z`);
  const shown = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(utcGuess);
  const hour = Number(shown.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(shown.find((part) => part.type === "minute")?.value ?? "0");
  const shownDay = `${shown.find((part) => part.type === "year")?.value}-${shown.find((part) => part.type === "month")?.value}-${shown.find((part) => part.type === "day")?.value}`;
  const dayDelta = shownDay === day ? 0 : shownDay > day ? -1 : 1;
  return new Date(utcGuess.getTime() - ((hour * 60 + minute) * 60 * 1000) + dayDelta * 24 * 60 * 60 * 1000);
}

function formatTime(value: Date): string {
  return `${String(value.getUTCHours()).padStart(2, "0")}:${String(value.getUTCMinutes()).padStart(2, "0")}`;
}

function readDays(recurrenceRule: string | null, dayOfWeek: DayOfWeek | null): DayOfWeek[] {
  const fromRule = (recurrenceRule ?? "")
    .split(",")
    .map((day) => day.trim())
    .filter((day): day is DayOfWeek => weekdays.includes(day as DayOfWeek));
  if (fromRule.length > 0) return fromRule;
  return dayOfWeek === null ? [] : [dayOfWeek];
}

function rank(performance: "critical" | "needs_attention" | "on_track"): number {
  if (performance === "critical") return 0;
  if (performance === "needs_attention") return 1;
  return 2;
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<{ error: "business" | "subscription" } | { timezone: string }> {
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { status: true, timezone: true } });
  if (business === null || business.status !== "ACTIVE") return { error: "business" };
  const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true } });
  const entitlement = subscription === null ? { operationalAccess: false } : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) return { error: "subscription" };
  return { timezone: business.timezone };
}
