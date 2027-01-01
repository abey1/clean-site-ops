import { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  ChartNoAxesColumn,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  ClipboardCheck,
  Clock3,
  MapPin,
  Package,
  ScanQrCode,
  TriangleAlert,
  Users,
  Wrench,
  Building2,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { DASHBOARD_ILLUSTRATIONS } from "../../assets/illustrations";
import { PageNotificationHost } from "../shell/page-notification";
import { shell } from "../../shell";
import type { WorkspaceSection } from "../shell/RoleWorkspace";
import { requestShifts, requestSites } from "../sites/SiteList";
import { type SiteShift } from "../sites/ShiftAssignmentCard";
import { CleanerAvatar } from "../sites/shift-display";
import { requestEmployees, type Employee } from "../staff/EmployeeList";
import {
  DashboardEmptyState,
  DashboardSection,
  DashboardSectionHeader,
  DashboardSiteCard,
  DashboardSkeleton,
  DashboardStatCard,
  IllustratedWelcomeBanner,
  QuickActionCard,
} from "./dashboard-ui";

type SiteRow = {
  id: string;
  siteName: string;
  addressLine1: string;
  suburb: string;
  state: string;
  postcode: string;
  status: "DRAFT" | "ACTIVE" | "INACTIVE";
};

type AttendanceRow = {
  id: string;
  siteName: string;
  cleanerName: string;
  checkedInAt: string;
  checkedOutAt: string | null;
  attendanceStatus: "CHECKED_IN" | "CHECKED_OUT";
};

type ReportRow = {
  id: string;
  siteName: string;
  submittedAt: string;
  status: "RECEIVED" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED_INVALID";
};

type InspectionRow = {
  inspectionId: string;
  siteName: string;
  status: string;
  submittedAt: string | null;
};

type ActivityItem = {
  id: string;
  title: string;
  detail: string;
  at: string;
  tone: "success" | "info" | "warning";
  section: WorkspaceSection;
};

type DashboardCounts = {
  supplyOpen: number;
  faultsOpen: number;
  inspectionIssues: number;
  publicReportsOpen: number;
};

type LoadState<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

export function SupervisorHome({
  sessionId,
  membershipId,
  firstName,
  email,
  onSection,
}: {
  sessionId: string;
  membershipId: string;
  firstName: string;
  email: string;
  onSection: (section: WorkspaceSection) => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [sites, setSites] = useState<LoadState<SiteRow[]>>({ status: "loading" });
  const [cleaners, setCleaners] = useState<LoadState<Employee[]>>({ status: "loading" });
  const [shifts, setShifts] = useState<LoadState<SiteShift[]>>({ status: "loading" });
  const [attendance, setAttendance] = useState<LoadState<AttendanceRow[]>>({ status: "loading" });
  const [reports, setReports] = useState<LoadState<ReportRow[]>>({ status: "loading" });
  const [inspections, setInspections] = useState<LoadState<InspectionRow[]>>({ status: "loading" });
  const [dashboard, setDashboard] = useState<LoadState<DashboardCounts>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setSites({ status: "loading" });
    setCleaners({ status: "loading" });
    setShifts({ status: "loading" });
    setAttendance({ status: "loading" });
    setReports({ status: "loading" });
    setInspections({ status: "loading" });
    setDashboard({ status: "loading" });
    void requestSites(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setSites({ status: "error", message: "Sites could not be loaded. Try again." });
        return;
      }
      setSites({
        status: "ready",
        data: result.sites.map((site) => ({
          id: site.id,
          siteName: site.siteName,
          addressLine1: site.addressLine1,
          suburb: site.suburb,
          state: site.state,
          postcode: site.postcode,
          status: site.status,
        })),
      });
    });
    void requestEmployees(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setCleaners({ status: "error", message: "Cleaners could not be loaded. Try again." });
        return;
      }
      setCleaners({ status: "ready", data: result.employees.filter((employee) => employee.role === "Cleaner") });
    });
    void requestShifts(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setShifts({ status: "error", message: "Shifts could not be loaded. Try again." });
        return;
      }
      setShifts({ status: "ready", data: result.shifts });
    });
    void loadAttendance(sessionId, membershipId).then((result) => {
      if (!cancelled) setAttendance(result);
    });
    void loadReports(sessionId, membershipId).then((result) => {
      if (!cancelled) setReports(result);
    });
    void loadInspections(sessionId, membershipId).then((result) => {
      if (!cancelled) setInspections(result);
    });
    void loadDashboard(sessionId, membershipId).then((result) => {
      if (!cancelled) setDashboard(result);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, reloadKey]);

  const greetingName = dashboardGreetingName(firstName, email);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const supplyOpen = dashboard.status === "ready" ? dashboard.data.supplyOpen : null;
  const faultsOpen = dashboard.status === "ready" ? dashboard.data.faultsOpen : null;
  const inspectionIssues = dashboard.status === "ready" ? dashboard.data.inspectionIssues : null;
  const openReports = dashboard.status === "ready" ? dashboard.data.publicReportsOpen : null;

  const activity = useMemo(() => buildActivity(attendance, reports, inspections), [attendance, reports, inspections]);
  const cleanerSiteCounts = useMemo(() => {
    if (shifts.status !== "ready" || cleaners.status !== "ready") return null;
    const today = todayIso();
    return new Map(cleaners.data.map((cleaner) => [cleaner.membershipId, assignedSiteCount(shifts.data, cleaner, today)]));
  }, [cleaners, shifts]);

  function openSites(siteId?: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("cleaner");
    url.searchParams.delete("cleanerTab");
    if (siteId === undefined) {
      url.searchParams.delete("site");
      url.searchParams.delete("tab");
      window.history.pushState({ siteBoard: true, siteId: null, tab: "overview" }, "", url);
    } else {
      url.searchParams.set("site", siteId);
      url.searchParams.delete("tab");
      window.history.pushState({ siteBoard: true, siteId, tab: "overview" }, "", url);
    }
    onSection("sites");
  }

  function openCleaners(membership?: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("site");
    url.searchParams.delete("tab");
    if (membership === undefined) {
      url.searchParams.delete("cleaner");
      url.searchParams.delete("cleanerTab");
      window.history.pushState({ cleanerBoard: true, cleanerId: null, tab: "overview" }, "", url);
    } else {
      url.searchParams.set("cleaner", membership);
      url.searchParams.delete("cleanerTab");
      window.history.pushState({ cleanerBoard: true, cleanerId: membership, tab: "overview" }, "", url);
    }
    onSection("employees");
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 md:gap-4">
      <IllustratedWelcomeBanner
        greeting={hello}
        name={greetingName}
        description="Here’s what’s happening today."
        illustrationSrc={DASHBOARD_ILLUSTRATIONS.supervisor}
      />
      <PageNotificationHost />

      <section aria-label="Quick actions" className="grid min-w-0 grid-cols-2 gap-2.5 md:grid-cols-4">
        <QuickActionCard
          title="Scan QR"
          description="Inspect & verify"
          icon={ScanQrCode}
          tone="mint"
          onClick={() => onSection("inspections")}
        />
        <QuickActionCard
          title="Supplies"
          description={supplyOpen === null ? "Review requests" : `${supplyOpen} open ${supplyOpen === 1 ? "request" : "requests"}`}
          icon={Package}
          tone="blue"
          onClick={() => onSection("supplies")}
        />
        <QuickActionCard
          title="Faults"
          description={faultsOpen === null ? "View issues" : `${faultsOpen} open ${faultsOpen === 1 ? "issue" : "issues"}`}
          icon={Wrench}
          tone="cream"
          onClick={() => onSection("equipment")}
        />
        <QuickActionCard
          title="Inspections"
          description={inspectionIssues === null ? "Manage inspections" : `${inspectionIssues} to review`}
          icon={ClipboardCheck}
          tone="lavender"
          onClick={() => onSection("inspections")}
        />
      </section>

      <div className="grid min-w-0 items-stretch gap-3 md:gap-4 lg:grid-cols-2">
        <DashboardSection className="h-full">
          <DashboardSectionHeader icon={Building2} title="My sites" actionLabel="View all" onAction={() => openSites()} />
          {sites.status === "loading" ? <DashboardSkeleton /> : null}
          {sites.status === "error" ? (
            <AnnouncementBanner variant="error" title="Sites could not be loaded" description={sites.message} action={{ label: "Try again", onClick: () => setReloadKey((value) => value + 1) }} />
          ) : null}
          {sites.status === "ready" && sites.data.length === 0 ? (
            <DashboardEmptyState text="No sites are assigned to you yet." />
          ) : null}
          {sites.status === "ready" && sites.data.length > 0 ? (
            <ul className="flex min-w-0 flex-col gap-2">
              {sites.data.slice(0, 3).map((site) => (
                <li key={site.id}>
                  <DashboardSiteCard
                    name={site.siteName}
                    address={`${site.addressLine1}, ${site.suburb} ${site.state} ${site.postcode}`}
                    status={site.status}
                    onClick={() => openSites(site.id)}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </DashboardSection>

        <DashboardSection className="h-full">
          <DashboardSectionHeader icon={Users} title="Cleaners" actionLabel="View all" onAction={() => openCleaners()} />
          {cleaners.status === "loading" ? <DashboardSkeleton /> : null}
          {cleaners.status === "error" ? (
            <AnnouncementBanner variant="error" title="Cleaners could not be loaded" description={cleaners.message} action={{ label: "Try again", onClick: () => setReloadKey((value) => value + 1) }} />
          ) : null}
          {cleaners.status === "ready" && cleaners.data.length === 0 ? (
            <DashboardEmptyState text="No cleaners are assigned to your sites yet." />
          ) : null}
          {cleaners.status === "ready" && cleaners.data.length > 0 ? (
            <ul className="flex min-w-0 flex-col gap-2">
              {cleaners.data.slice(0, 3).map((cleaner) => {
                const title = cleanerTitle(cleaner);
                const siteCount = cleanerSiteCounts?.get(cleaner.membershipId);
                return (
                  <li key={cleaner.membershipId}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[14px] border border-border bg-card px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none hover:bg-surface-subtle"
                      onClick={() => openCleaners(cleaner.membershipId)}
                    >
                      <CleanerAvatar name={cleaner.name} email={cleaner.email} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold break-words text-foreground">{title}</span>
                        <span className="mt-0.5 block text-xs break-words text-muted-foreground">
                          Cleaner · {siteCount === undefined ? "Assigned sites" : assignedSiteLabel(siteCount)}
                        </span>
                      </span>
                      <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cleaner.deactivated ? "bg-destructive-soft text-destructive" : "bg-overview-assigned text-overview-assigned-foreground"}`}>
                        {cleaner.deactivated ? <CircleMinus aria-hidden="true" className="size-3.5" /> : <CircleCheck aria-hidden="true" className="size-3.5" />}
                        {cleaner.deactivated ? "Inactive" : "Active"}
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </DashboardSection>
      </div>

      <DashboardSection>
        <DashboardSectionHeader icon={ChartNoAxesColumn} title="Quick stats" />
        <div className="grid min-w-0 grid-cols-2 gap-2.5 md:grid-cols-4">
          <DashboardStatCard
            label="Sites"
            icon={MapPin}
            value={sites.status === "ready" ? sites.data.length : null}
            error={sites.status === "error"}
            onClick={() => openSites()}
          />
          <DashboardStatCard
            label="Cleaners"
            icon={Users}
            value={cleaners.status === "ready" ? cleaners.data.length : null}
            error={cleaners.status === "error"}
            onClick={() => openCleaners()}
          />
          <DashboardStatCard
            label="Active shifts"
            icon={CalendarCheck}
            value={shifts.status === "ready" ? shifts.data.filter((shift) => shift.status === "ACTIVE").length : null}
            error={shifts.status === "error"}
            onClick={() => openSites()}
          />
          <DashboardStatCard
            label="Open reports"
            icon={TriangleAlert}
            tone="orange"
            value={openReports}
            error={dashboard.status === "error"}
            onClick={() => onSection("reports")}
          />
        </div>
      </DashboardSection>

      <DashboardSection>
        <DashboardSectionHeader icon={Clock3} title="Recent activity" />
        {activity.status === "loading" ? <DashboardSkeleton rows={3} /> : null}
        {activity.status === "error" ? (
          <AnnouncementBanner variant="error" title="Recent activity could not be loaded" description={activity.message} action={{ label: "Try again", onClick: () => setReloadKey((value) => value + 1) }} />
        ) : null}
        {activity.status === "ready" && activity.data.length === 0 ? (
          <DashboardEmptyState text="No recent activity is available for your sites." />
        ) : null}
        {activity.status === "ready" && activity.data.length > 0 ? (
          <ul className="flex min-w-0 flex-col gap-2">
            {activity.data.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[14px] border border-border bg-card px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none hover:bg-surface-subtle"
                  onClick={() => onSection(item.section)}
                >
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                    item.tone === "success" ? "bg-overview-assigned text-overview-assigned-foreground" : item.tone === "warning" ? "bg-warning-soft text-warning" : "bg-info-soft text-info"
                  }`}>
                    {item.tone === "success" ? <CircleCheck aria-hidden="true" className="size-5" /> : item.tone === "warning" ? <TriangleAlert aria-hidden="true" className="size-5" /> : <Clock3 aria-hidden="true" className="size-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold break-words text-foreground">{item.title}</span>
                    <span className="mt-0.5 block text-xs break-words text-muted-foreground">{item.detail} · {relativeTime(item.at)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </DashboardSection>
    </div>
  );
}

function dashboardGreetingName(firstName: string, email: string): string {
  const name = firstName.trim();
  if (name !== "" && name !== "Supervisor") return name;
  const mail = email.trim();
  return mail === "" ? "Supervisor" : mail;
}

function cleanerTitle(cleaner: Employee): string {
  const name = cleaner.name.trim();
  if (name !== "" && name.toLowerCase() !== cleaner.email.trim().toLowerCase()) return name;
  return cleaner.email;
}

function assignedSiteLabel(count: number): string {
  if (count === 0) return "No assigned sites";
  if (count === 1) return "1 assigned site";
  return `${count} assigned sites`;
}

function assignedSiteCount(shifts: SiteShift[], cleaner: Employee, today: string): number {
  const sites = new Set<string>();
  for (const shift of shifts) {
    const assigned = shift.assignments.some((assignment) => {
      if (assignment.assignmentStatus === "ENDED") return false;
      if (assignment.startDate > today) return false;
      if (assignment.endDate !== null && assignment.endDate < today) return false;
      return assignment.cleanerUserId === cleaner.userId || assignment.cleanerEmail.trim().toLowerCase() === cleaner.email.trim().toLowerCase();
    });
    if (assigned) sites.add(shift.siteId);
  }
  return sites.size;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function relativeTime(value: string): string {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "Recently";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function buildActivity(
  attendance: LoadState<AttendanceRow[]>,
  reports: LoadState<ReportRow[]>,
  inspections: LoadState<InspectionRow[]>,
): LoadState<ActivityItem[]> {
  if (attendance.status === "loading" || reports.status === "loading" || inspections.status === "loading") {
    return { status: "loading" };
  }
  if (attendance.status === "error" && reports.status === "error" && inspections.status === "error") {
    return { status: "error", message: "Recent activity could not be loaded. Try again." };
  }
  const items: ActivityItem[] = [];
  if (attendance.status === "ready") {
    for (const row of attendance.data) {
      items.push({
        id: `in-${row.id}`,
        title: "Cleaner checked in",
        detail: `${row.cleanerName} · ${row.siteName}`,
        at: row.checkedInAt,
        tone: "info",
        section: "attendance",
      });
      if (row.checkedOutAt !== null) {
        items.push({
          id: `out-${row.id}`,
          title: "Cleaner checked out",
          detail: `${row.cleanerName} · ${row.siteName}`,
          at: row.checkedOutAt,
          tone: "success",
          section: "attendance",
        });
      }
    }
  }
  if (reports.status === "ready") {
    for (const report of reports.data) {
      items.push({
        id: `report-${report.id}`,
        title: "New cleaning report",
        detail: report.siteName,
        at: report.submittedAt,
        tone: "warning",
        section: "reports",
      });
    }
  }
  if (inspections.status === "ready") {
    for (const inspection of inspections.data) {
      if (inspection.submittedAt === null) continue;
      items.push({
        id: `inspection-${inspection.inspectionId}`,
        title: "Inspection completed",
        detail: inspection.siteName,
        at: inspection.submittedAt,
        tone: "success",
        section: "inspections",
      });
    }
  }
  items.sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime());
  return { status: "ready", data: items.slice(0, 5) };
}

async function postJson(path: string, sessionId: string, membershipId: string): Promise<unknown> {
  const response = await fetch(`${shell.apiBaseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  return response.json();
}

async function loadDashboard(sessionId: string, membershipId: string): Promise<LoadState<DashboardCounts>> {
  try {
    const payload = (await postJson("/dashboard/sites", sessionId, membershipId)) as { outcome?: unknown; sites?: unknown };
    if (payload.outcome !== "listed" || !Array.isArray(payload.sites)) {
      return { status: "error", message: "Dashboard counts could not be loaded. Try again." };
    }
    const counts = payload.sites.reduce<DashboardCounts>((total, item) => {
      if (typeof item !== "object" || item === null) return total;
      const row = item as Record<string, unknown>;
      return {
        supplyOpen: total.supplyOpen + (typeof row.supplyOpen === "number" ? row.supplyOpen : 0),
        faultsOpen: total.faultsOpen + (typeof row.faultsOpen === "number" ? row.faultsOpen : 0),
        inspectionIssues: total.inspectionIssues + (typeof row.inspectionIssues === "number" ? row.inspectionIssues : 0),
        publicReportsOpen: total.publicReportsOpen + (typeof row.publicReportsOpen === "number" ? row.publicReportsOpen : 0),
      };
    }, { supplyOpen: 0, faultsOpen: 0, inspectionIssues: 0, publicReportsOpen: 0 });
    return { status: "ready", data: counts };
  } catch {
    return { status: "error", message: "Dashboard counts could not be loaded. Try again." };
  }
}

async function loadAttendance(sessionId: string, membershipId: string): Promise<LoadState<AttendanceRow[]>> {
  try {
    const payload = (await postJson("/attendance/review", sessionId, membershipId)) as { outcome?: unknown; attendance?: unknown };
    if (payload.outcome !== "listed" || !Array.isArray(payload.attendance)) {
      return { status: "error", message: "Attendance could not be loaded. Try again." };
    }
    const rows = payload.attendance.flatMap((item) => {
      if (typeof item !== "object" || item === null) return [];
      const row = item as Record<string, unknown>;
      if (typeof row.id !== "string" || typeof row.siteName !== "string" || typeof row.checkedInAt !== "string") return [];
      return [{
        id: row.id,
        siteName: row.siteName,
        cleanerName: typeof row.cleanerName === "string" && row.cleanerName.trim() !== "" ? row.cleanerName : "Cleaner",
        checkedInAt: row.checkedInAt,
        checkedOutAt: typeof row.checkedOutAt === "string" ? row.checkedOutAt : null,
        attendanceStatus: row.attendanceStatus === "CHECKED_OUT" ? "CHECKED_OUT" as const : "CHECKED_IN" as const,
      }];
    });
    return { status: "ready", data: rows };
  } catch {
    return { status: "error", message: "Attendance could not be loaded. Try again." };
  }
}

async function loadReports(sessionId: string, membershipId: string): Promise<LoadState<ReportRow[]>> {
  try {
    const payload = (await postJson("/reports", sessionId, membershipId)) as { outcome?: unknown; reports?: unknown };
    if (payload.outcome !== "listed" || !Array.isArray(payload.reports)) {
      return { status: "error", message: "Cleaning reports could not be loaded. Try again." };
    }
    const rows: ReportRow[] = [];
    for (const item of payload.reports) {
      if (typeof item !== "object" || item === null) continue;
      const row = item as Record<string, unknown>;
      if (typeof row.id !== "string" || typeof row.siteName !== "string" || typeof row.submittedAt !== "string") continue;
      const status = row.status;
      if (status !== "RECEIVED" && status !== "IN_PROGRESS" && status !== "RESOLVED" && status !== "DISMISSED_INVALID") continue;
      rows.push({ id: row.id, siteName: row.siteName, submittedAt: row.submittedAt, status });
    }
    return { status: "ready", data: rows };
  } catch {
    return { status: "error", message: "Cleaning reports could not be loaded. Try again." };
  }
}

async function loadInspections(sessionId: string, membershipId: string): Promise<LoadState<InspectionRow[]>> {
  try {
    const payload = (await postJson("/inspections/history", sessionId, membershipId)) as { outcome?: unknown; inspections?: unknown };
    if (payload.outcome !== "listed" || !Array.isArray(payload.inspections)) {
      return { status: "error", message: "Inspections could not be loaded. Try again." };
    }
    const rows = payload.inspections.flatMap((item) => {
      if (typeof item !== "object" || item === null) return [];
      const row = item as Record<string, unknown>;
      if (typeof row.inspectionId !== "string" || typeof row.siteName !== "string" || typeof row.status !== "string") return [];
      return [{
        inspectionId: row.inspectionId,
        siteName: row.siteName,
        status: row.status,
        submittedAt: typeof row.submittedAt === "string" ? row.submittedAt : null,
      }];
    });
    return { status: "ready", data: rows };
  } catch {
    return { status: "error", message: "Inspections could not be loaded. Try again." };
  }
}
