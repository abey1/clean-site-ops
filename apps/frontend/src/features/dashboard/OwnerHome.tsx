import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  Building2,
  CalendarCheck,
  ChartNoAxesColumn,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Clock3,
  FileWarning,
  Mail,
  MapPin,
  Package,
  TriangleAlert,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { DASHBOARD_ILLUSTRATIONS } from "../../assets/illustrations";
import { PageNotificationHost } from "../shell/page-notification";
import { shell } from "../../shell";
import { useShiftCountdown } from "../attendance/use-shift-countdown";
import { CleanerAvatar } from "../sites/shift-display";
import type { WorkspaceSection } from "../shell/RoleWorkspace";
import {
  DashboardEmptyState,
  DashboardListItem,
  DashboardSection,
  DashboardSectionHeader,
  DashboardSkeleton,
  DashboardStatCard,
  DashboardStatusBadge,
  IllustratedWelcomeBanner,
  QuickActionCard,
} from "./dashboard-ui";

type Performance = "on_track" | "needs_attention" | "critical";

type OwnerDashboard = {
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
  }>;
  sites: Array<{
    siteId: string;
    siteName: string;
    cleanerCount: number;
    supervisorCount: number;
    performance: Performance;
  }>;
  weeklyAttendance: {
    days: Array<{ date: string; label: string; completed: number; missedOrLate: number; onTimeCompleted: number }>;
    completed: number;
    missedOrLate: number;
    completionPercent: number | null;
  };
  activity: Array<{
    id: string;
    title: string;
    detail: string;
    at: string;
    section: WorkspaceSection;
  }>;
};

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; data: OwnerDashboard };

export function OwnerHome({
  sessionId,
  membershipId,
  firstName,
  onSection,
}: {
  sessionId: string;
  membershipId: string;
  firstName: string;
  onSection: (section: WorkspaceSection) => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [dashboard, setDashboard] = useState<LoadState>({ status: "loading" });
  const name = firstName.trim() === "" || firstName === "Owner" ? "there" : firstName;

  useEffect(() => {
    let cancelled = false;
    setDashboard({ status: "loading" });
    void loadDashboard(sessionId, membershipId).then((result) => {
      if (!cancelled) setDashboard(result);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, reloadKey]);

  const data = dashboard.status === "ready" ? dashboard.data : null;
  const retry = () => setReloadKey((value) => value + 1);

  function openSection(section: WorkspaceSection, key?: string, value?: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("site");
    url.searchParams.delete("tab");
    url.searchParams.delete("add");
    if (key !== undefined && value !== undefined) url.searchParams.set(key, value);
    window.history.replaceState(window.history.state, "", url);
    onSection(section);
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 md:gap-4">
      <IllustratedWelcomeBanner
        greeting="Welcome back"
        name={name}
        description="Here's what's happening with your business today."
        illustrationSrc={DASHBOARD_ILLUSTRATIONS.owner}
        greetingLayout="inline"
        bannerClassName="min-h-[10.5rem] pb-0 md:min-h-[11.5rem]"
        contentClassName="max-w-[58%] pb-16 md:max-w-[46%] md:pb-0"
        illustrationClassName="dashboard-welcome-illustration pointer-events-none absolute right-0 bottom-0 h-auto w-[58%] max-w-[16rem] object-contain object-right-bottom select-none md:h-[92%] md:w-auto md:max-w-[54%]"
      />
      <PageNotificationHost />

      <section aria-label="Quick actions" className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        <QuickActionCard title="Add site" description="Create a new cleaning site" icon={MapPin} tone="mint" showChevron onClick={() => openSection("sites", "add", "site")} />
        <QuickActionCard title="Invite staff" description="Cleaner, supervisor or receptionist" icon={UserPlus} tone="blue" showChevron onClick={() => openSection("employees")} />
        <QuickActionCard
          title="Approve requests"
          description={countLabel(data?.pendingApprovals, "request pending", "requests pending", "Pending approval")}
          icon={Package}
          tone="cream"
          showChevron
          onClick={() => openSection("supplies")}
        />
        <QuickActionCard title="View reports" description="Attendance, inspections and more" icon={ChartNoAxesColumnIncreasing} tone="lavender" showChevron onClick={() => openSection("attendance")} />
      </section>

      <DashboardSection header={<DashboardSectionHeader icon={ChartNoAxesColumn} title="Business overview" className="mb-0" />}>
        {dashboard.status === "error" ? (
          <AnnouncementBanner variant="error" title="Business overview could not be loaded" description="Try again." action={{ label: "Try again", onClick: retry }} />
        ) : (
          <div className="grid min-w-0 grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-8">
            <DashboardStatCard compact tone="mint" icon={MapPin} label="Sites" value={data?.overview.sites.total ?? null} error={false} detail={data === null ? undefined : `${data.overview.sites.active} Active · ${data.overview.sites.draft} Draft · ${data.overview.sites.inactive} Inactive`} onClick={() => openSection("sites")} />
            <DashboardStatCard compact tone="blue" icon={Users} label="Total staff" value={data?.overview.staff.total ?? null} error={false} detail={data === null ? undefined : staffDetail(data.overview.staff)} onClick={() => openSection("employees")} />
            <DashboardStatCard compact tone="mint" icon={CalendarCheck} label="Active shifts" value={data?.overview.activeShiftsToday ?? null} error={false} detail="Today" onClick={() => openSection("sites")} />
            <DashboardStatCard compact tone="blue" icon={Users} label="Currently working" value={data?.overview.currentlyWorking ?? null} error={false} onClick={() => openSection("attendance")} />
            <DashboardStatCard compact tone="cream" icon={Package} label="Supply requests" value={data?.overview.supplyRequestsOpen ?? null} error={false} detail="Pending approval" onClick={() => openSection("supplies")} />
            <DashboardStatCard compact tone="cream" icon={TriangleAlert} label="Equipment faults" value={data?.overview.equipmentFaults.total ?? null} error={false} detail={data === null ? undefined : `${data.overview.equipmentFaults.high} High · ${data.overview.equipmentFaults.medium} Medium`} onClick={() => openSection("equipment")} />
            <DashboardStatCard compact tone="lavender" icon={ClipboardList} label="Inspections" value={data?.overview.inspectionsOpen ?? null} error={false} detail="Awaiting response" onClick={() => openSection("inspections")} />
            <DashboardStatCard
              compact
              tone="mint"
              icon={CircleCheck}
              label="Attendance compliance"
              value={data?.overview.attendanceCompliancePercent ?? null}
              display={data === null ? undefined : data.overview.attendanceCompliancePercent === null ? "—" : `${data.overview.attendanceCompliancePercent}%`}
              error={false}
              detail={data?.overview.attendanceCompliancePercent === null ? "Not enough attendance yet" : "Last 7 days"}
              onClick={() => openSection("attendance")}
            />
          </div>
        )}
      </DashboardSection>

      <div className="grid min-w-0 items-stretch gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
        <DashboardSection
          className="h-full"
          header={<DashboardSectionHeader icon={Bell} title="Attention required" actionLabel="View all" onAction={() => openSection(firstAttention(data))} className="mb-0" />}
        >
          <SectionBody status={dashboard.status} errorTitle="Attention items could not be loaded" empty={data !== null && attentionTotal(data) === 0} emptyText="No outstanding issues. Your business is running smoothly." loadingRows={4} onRetry={retry}>
            {data !== null ? (
              <ul className="flex min-w-0 flex-col gap-2">
                {attentionRows(data).map((row) => (
                  <li key={row.title}>
                    <DashboardListItem
                      leading={<IconWell tone={row.tone}>{row.icon}</IconWell>}
                      title={row.title}
                      badge={<CountBadge value={row.count} tone={row.tone} />}
                      onClick={() => openSection(row.section)}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionBody>
        </DashboardSection>

        <DashboardSection
          className="h-full"
          header={<DashboardSectionHeader icon={Users} title="Live workforce" actionLabel="View all" onAction={() => openSection("attendance")} className="mb-0" />}
        >
          {data !== null ? (
            <p className="mb-2 flex items-center gap-2 text-xs font-medium text-primary">
              <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
              {data.overview.currentlyWorking} working now
            </p>
          ) : null}
          <SectionBody status={dashboard.status} errorTitle="Live workforce could not be loaded" empty={data !== null && data.workforce.length === 0} emptyText="No cleaners are checked in right now." loadingRows={3} onRetry={retry}>
            {data !== null && data.workforce.length > 0 ? (
              <ul className="flex min-w-0 flex-col gap-2">
                {data.workforce.map((row) => (
                  <li key={row.id}>
                    <WorkforceRow row={row} serverNow={data.serverNow} onClick={() => openSection("attendance")} />
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionBody>
        </DashboardSection>

        <DashboardSection
          className="h-full"
          header={<DashboardSectionHeader icon={Building2} title="Site performance" actionLabel="View all" onAction={() => openSection("sites")} className="mb-0" />}
        >
          <SectionBody status={dashboard.status} errorTitle="Site performance could not be loaded" empty={data !== null && data.sites.length === 0} emptyText="No sites have been added yet." loadingRows={3} onRetry={retry}>
            {data !== null && data.sites.length > 0 ? (
              <ul className="flex min-w-0 flex-col gap-2">
                {data.sites.map((site) => (
                  <li key={site.siteId}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[14px] border border-border bg-card px-3 py-2.5 text-left hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      onClick={() => openSection("sites", "site", site.siteId)}
                    >
                      <IconWell tone="mint"><Building2 aria-hidden="true" className="size-5" strokeWidth={1.75} /></IconWell>
                      <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold break-words text-foreground">{site.siteName}</span>
                          <span className="mt-0.5 block text-xs break-words text-muted-foreground">
                            {site.cleanerCount} {site.cleanerCount === 1 ? "cleaner" : "cleaners"} · {site.supervisorCount} {site.supervisorCount === 1 ? "supervisor" : "supervisors"}
                          </span>
                        </span>
                        <DashboardStatusBadge label={performanceLabel(site.performance)} tone={performanceTone(site.performance)} />
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionBody>
        </DashboardSection>
      </div>

      <div className="grid min-w-0 items-stretch gap-3 md:grid-cols-2 md:gap-4">
        <DashboardSection className="h-full" header={<DashboardSectionHeader icon={ChartNoAxesColumn} title="Weekly attendance (last 7 days)" className="mb-0" />}>
          <SectionBody status={dashboard.status} errorTitle="Weekly attendance could not be loaded" empty={false} emptyText="" loadingRows={3} onRetry={retry}>
            {data !== null ? <WeeklyAttendanceChart weekly={data.weeklyAttendance} /> : null}
          </SectionBody>
        </DashboardSection>

        <DashboardSection
          className="h-full"
          header={<DashboardSectionHeader icon={Clock3} title="Recent activity" actionLabel="View all" onAction={() => openSection("audit")} className="mb-0" />}
        >
          <SectionBody status={dashboard.status} errorTitle="Recent activity could not be loaded" empty={data !== null && data.activity.length === 0} emptyText="No recent activity." loadingRows={3} onRetry={retry}>
            {data !== null && data.activity.length > 0 ? (
              <ul className="flex min-w-0 flex-col gap-2">
                {data.activity.map((item) => (
                  <li key={item.id}>
                    <DashboardListItem
                      leading={<IconWell tone={activityTone(item.section)}>{activityIcon(item.section)}</IconWell>}
                      title={item.title}
                      detail={`${item.detail} · ${relativeTime(item.at)}`}
                      onClick={() => openSection(item.section)}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionBody>
        </DashboardSection>
      </div>
    </div>
  );
}

function WorkforceRow({
  row,
  serverNow,
  onClick,
}: {
  row: OwnerDashboard["workforce"][number];
  serverNow: string;
  onClick: () => void;
}) {
  const countdown = useShiftCountdown({
    checkedInAt: row.checkedInAt,
    expectedFinishAt: row.expectedFinishAt,
    expectedDurationMinutes: row.expectedDurationMinutes,
    serverNow,
    active: true,
  });
  return (
    <button
      type="button"
      className="flex min-h-11 w-full min-w-0 flex-wrap items-center gap-3 rounded-[14px] border border-border bg-card px-3 py-2.5 text-left hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onClick={onClick}
    >
      <CleanerAvatar name={row.cleanerName} email={row.cleanerEmail} size={40} />
      <span className="min-w-0 flex-1 basis-[8.5rem]">
        <span className="block text-sm font-semibold break-words text-foreground">{row.cleanerName}</span>
        <span className="mt-0.5 block text-xs break-words text-muted-foreground">{row.siteName}</span>
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-overview-mint">
          <span className="block h-full rounded-full bg-primary" style={{ width: `${countdown.progressPercent}%` }} />
        </span>
      </span>
      <span className="ml-auto shrink-0 text-right">
        <span className="block text-sm font-semibold text-foreground">{countdown.completed ? countdown.overtimeLabel : countdown.label.replace(" remaining", "")}</span>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">{countdown.completed ? "Overdue" : "Remaining"}</span>
      </span>
    </button>
  );
}

function WeeklyAttendanceChart({ weekly }: { weekly: OwnerDashboard["weeklyAttendance"] }) {
  const max = Math.max(1, ...weekly.days.map((day) => day.onTimeCompleted + day.missedOrLate));
  if (weekly.days.every((day) => day.completed === 0 && day.missedOrLate === 0)) {
    return <DashboardEmptyState text="No attendance has been recorded in the last 7 days." />;
  }
  return (
    <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-stretch">
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-primary" aria-hidden="true" />Completed shifts</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-warning" aria-hidden="true" />Missed / late shifts</span>
        </div>
        <div className="flex h-40 items-end gap-2" role="img" aria-label="Completed and missed or late shifts for the last 7 days">
          <div className="flex h-[148px] w-6 shrink-0 flex-col justify-between pb-5 text-right text-[11px] text-muted-foreground" aria-hidden="true">
            <span>{max}</span>
            <span>{Math.round(max / 2)}</span>
            <span>0</span>
          </div>
          {weekly.days.map((day) => {
            const total = day.onTimeCompleted + day.missedOrLate;
            const heightPx = total === 0 ? 0 : Math.max(8, Math.round((total / max) * 128));
            const latePx = total === 0 ? 0 : Math.round((day.missedOrLate / total) * heightPx);
            return (
              <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <div
                  className="flex w-full max-w-8 flex-col justify-end overflow-hidden rounded-t-md"
                  style={{ height: `${heightPx}px` }}
                  title={`${day.label}: ${day.completed} completed, ${day.missedOrLate} missed or late`}
                >
                  <div className="w-full bg-warning" style={{ height: `${latePx}px` }} />
                  <div className="w-full bg-primary" style={{ height: `${Math.max(0, heightPx - latePx)}px` }} />
                </div>
                <span className="text-[11px] text-muted-foreground">{day.label}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 md:w-40 md:grid-cols-1">
        <SummaryTile label="Completed" value={String(weekly.completed)} />
        <SummaryTile label="Missed / Late" value={String(weekly.missedOrLate)} />
        <SummaryTile label="Completion rate" value={weekly.completionPercent === null ? "—" : `${weekly.completionPercent}%`} accent />
      </div>
    </div>
  );
}

function SummaryTile({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`rounded-[14px] border px-3 py-2 ${accent ? "border-overview-mint-border bg-overview-mint" : "border-border bg-surface-subtle"}`}>
      <p className="text-lg font-bold text-foreground">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function SectionBody({
  status,
  errorTitle,
  empty,
  emptyText,
  loadingRows,
  onRetry,
  children,
}: {
  status: LoadState["status"];
  errorTitle: string;
  empty: boolean;
  emptyText: string;
  loadingRows: number;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (status === "loading") return <DashboardSkeleton rows={loadingRows} />;
  if (status === "error") {
    return <AnnouncementBanner variant="error" title={errorTitle} description="Try again." action={{ label: "Try again", onClick: onRetry }} />;
  }
  if (empty) return <DashboardEmptyState text={emptyText} />;
  return children;
}

function IconWell({ tone, children }: { tone: "mint" | "blue" | "cream" | "lavender" | "rose"; children: ReactNode }) {
  const className = tone === "blue"
    ? "bg-overview-blue text-overview-blue-icon"
    : tone === "cream"
      ? "bg-overview-cream text-warning"
      : tone === "lavender"
        ? "bg-overview-lavender text-overview-lavender-icon"
        : tone === "rose"
          ? "bg-destructive-soft text-destructive"
          : "bg-overview-icon text-primary";
  return <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${className}`}>{children}</span>;
}

function CountBadge({ value, tone }: { value: number; tone: "mint" | "blue" | "cream" | "lavender" | "rose" }) {
  const className = tone === "blue" || tone === "lavender"
    ? "bg-overview-blue text-overview-blue-icon"
    : tone === "rose"
      ? "bg-destructive-soft text-destructive"
      : "bg-overview-cream text-warning-foreground";
  return <span className={`inline-flex min-w-7 justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${className}`}>{value}</span>;
}

function attentionRows(data: OwnerDashboard) {
  return [
    { title: "Supply requests pending approval", count: data.attention.supplyPending, section: "supplies" as const, tone: "cream" as const, icon: <Package aria-hidden="true" className="size-5" strokeWidth={1.75} /> },
    { title: "Equipment faults requiring attention", count: data.attention.faultsOpen, section: "equipment" as const, tone: "rose" as const, icon: <Wrench aria-hidden="true" className="size-5" strokeWidth={1.75} /> },
    { title: "Inspections awaiting response", count: data.attention.inspectionsOpen, section: "inspections" as const, tone: "lavender" as const, icon: <ClipboardList aria-hidden="true" className="size-5" strokeWidth={1.75} /> },
    { title: "Open cleaning reports", count: data.attention.reportsOpen, section: "reports" as const, tone: "cream" as const, icon: <FileWarning aria-hidden="true" className="size-5" strokeWidth={1.75} /> },
    { title: "Unassigned shifts", count: data.attention.unassignedShifts, section: "sites" as const, tone: "rose" as const, icon: <CalendarCheck aria-hidden="true" className="size-5" strokeWidth={1.75} /> },
    { title: "Pending staff invitations", count: data.attention.pendingInvitations, section: "employees" as const, tone: "blue" as const, icon: <Mail aria-hidden="true" className="size-5" strokeWidth={1.75} /> },
  ].filter((row) => row.count > 0);
}

function attentionTotal(data: OwnerDashboard): number {
  return data.attention.supplyPending + data.attention.faultsOpen + data.attention.inspectionsOpen + data.attention.reportsOpen + data.attention.unassignedShifts + data.attention.pendingInvitations;
}

function firstAttention(data: OwnerDashboard | null): WorkspaceSection {
  if (data === null) return "supplies";
  return attentionRows(data)[0]?.section ?? "supplies";
}

function performanceLabel(value: Performance): string {
  if (value === "critical") return "Critical";
  if (value === "needs_attention") return "Needs attention";
  return "On track";
}

function performanceTone(value: Performance): "green" | "amber" | "red" {
  if (value === "on_track") return "green";
  if (value === "needs_attention") return "amber";
  return "red";
}

function activityTone(section: WorkspaceSection): "mint" | "blue" | "cream" | "lavender" {
  if (section === "employees") return "blue";
  if (section === "equipment") return "cream";
  if (section === "inspections" || section === "reports") return "lavender";
  return "mint";
}

function activityIcon(section: WorkspaceSection): ReactNode {
  if (section === "employees") return <UserPlus aria-hidden="true" className="size-5" strokeWidth={1.75} />;
  if (section === "equipment") return <Wrench aria-hidden="true" className="size-5" strokeWidth={1.75} />;
  if (section === "inspections") return <ClipboardList aria-hidden="true" className="size-5" strokeWidth={1.75} />;
  if (section === "reports") return <FileWarning aria-hidden="true" className="size-5" strokeWidth={1.75} />;
  if (section === "sites") return <Building2 aria-hidden="true" className="size-5" strokeWidth={1.75} />;
  if (section === "supplies") return <Package aria-hidden="true" className="size-5" strokeWidth={1.75} />;
  return <CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.75} />;
}

function staffDetail(staff: OwnerDashboard["overview"]["staff"]): string {
  return [
    `${staff.supervisors} ${staff.supervisors === 1 ? "Supervisor" : "Supervisors"}`,
    `${staff.cleaners} ${staff.cleaners === 1 ? "Cleaner" : "Cleaners"}`,
    `${staff.receptionists} ${staff.receptionists === 1 ? "Receptionist" : "Receptionists"}`,
    `${staff.owners} ${staff.owners === 1 ? "Owner" : "Owners"}`,
  ].join(" · ");
}

function countLabel(value: number | undefined, singular: string, plural: string, fallback: string): string {
  if (value === undefined) return fallback;
  return `${value} ${value === 1 ? singular : plural}`;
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

async function loadDashboard(sessionId: string, membershipId: string): Promise<LoadState> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/dashboard/owner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const payload = (await response.json()) as Partial<OwnerDashboard> & { outcome?: unknown };
    if (payload.outcome !== "listed" || payload.overview === undefined || payload.attention === undefined || !Array.isArray(payload.workforce) || !Array.isArray(payload.sites) || payload.weeklyAttendance === undefined || !Array.isArray(payload.activity)) {
      return { status: "error" };
    }
    return { status: "ready", data: payload as OwnerDashboard };
  } catch {
    return { status: "error" };
  }
}
