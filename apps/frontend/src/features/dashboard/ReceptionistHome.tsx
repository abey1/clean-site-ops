import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  ChartNoAxesColumn,
  CircleCheck,
  Clock3,
  Mail,
  MessageSquare,
  Package,
  PackageCheck,
  PackagePlus,
  UserPlus,
  Users,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Button } from "@/components/ui/button";
import { DASHBOARD_ILLUSTRATIONS } from "../../assets/illustrations";
import { PageNotificationHost } from "../shell/page-notification";
import { shell } from "../../shell";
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

type ApprovedLine = {
  itemName: string;
  unitOfMeasure: string;
  requestedQuantity: string;
};

type ApprovedRequest = {
  id: string;
  siteName: string;
  approvedAt: string;
  lines: ApprovedLine[];
};

type CatalogueItem = {
  id: string;
  itemName: string;
  category: string | null;
  unitOfMeasure: string;
  isActive: boolean;
};

type Invitation = {
  id: string;
  email: string;
  role: "Cleaner" | "Supervisor";
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
  createdAt: string;
};

type Activity = {
  id: string;
  title: string;
  detail: string;
  at: string;
  section: WorkspaceSection;
};

type Dashboard = {
  approvedToday: number;
  activeItems: number;
  pendingInvitations: number;
  unreadNotifications: number;
  unreadMessages: number;
  approvedRequests: ApprovedRequest[];
  catalogue: CatalogueItem[];
  invitations: Invitation[];
  activity: Activity[];
};

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; data: Dashboard };

export function ReceptionistHome({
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
  const name = firstName.trim() === "" || firstName === "Receptionist" ? "there" : firstName;
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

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
    url.searchParams.delete("request");
    url.searchParams.delete("item");
    if (key !== undefined && value !== undefined) url.searchParams.set(key, value);
    window.history.replaceState(window.history.state, "", url);
    onSection(section);
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 md:gap-4">
      <IllustratedWelcomeBanner
        greeting={hello}
        name={name}
        description="Here's what's happening today."
        illustrationSrc={DASHBOARD_ILLUSTRATIONS.receptionist}
        greetingLayout="inline"
        bannerClassName="min-h-[10.5rem] pb-0 md:min-h-[11.5rem]"
        contentClassName="max-w-[58%] pb-16 md:max-w-[46%] md:pb-0"
        illustrationClassName="dashboard-welcome-illustration pointer-events-none absolute right-0 bottom-0 h-auto w-[62%] max-w-[18rem] object-contain object-right-bottom select-none md:w-[min(50%,38rem)] md:max-w-none"
      />
      <PageNotificationHost />

      <section aria-label="Quick actions" className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        <QuickActionCard
          title="Approved requests"
          description={countLabel(data?.approvedToday, "approved today", "approved today", "Approved today")}
          icon={Package}
          tone="mint"
          showChevron
          onClick={() => onSection("supplies")}
        />
        <QuickActionCard
          title="Supply catalogue"
          description={countLabel(data?.activeItems, "active item", "active items", "Active items")}
          icon={Package}
          tone="blue"
          showChevron
          onClick={() => onSection("catalogue")}
        />
        <QuickActionCard
          title="Invite staff"
          description="Cleaner or supervisor"
          icon={UserPlus}
          tone="cream"
          showChevron
          onClick={() => onSection("employees")}
        />
        <QuickActionCard
          title="Messages"
          description={countLabel(data?.unreadMessages, "unread conversation", "unread conversations", "Unread messages")}
          icon={MessageSquare}
          tone="lavender"
          showChevron
          onClick={() => onSection("messages")}
        />
      </section>

      <DashboardSection
        header={(
          <DashboardSectionHeader
            icon={Package}
            title="Approved supply requests"
            actionLabel="View all"
            onAction={() => onSection("supplies")}
            className="mb-0"
          />
        )}
      >
        <SectionBody
          status={dashboard.status}
          errorTitle="Approved supply requests could not be loaded"
          empty={data !== null && data.approvedRequests.length === 0}
          emptyText="No approved supply requests."
          loadingRows={3}
          onRetry={retry}
        >
          {data !== null && data.approvedRequests.length > 0 ? (
            <ul className="flex min-w-0 flex-col gap-2">
              {data.approvedRequests.map((request) => (
                <li key={request.id}>
                  <DashboardListItem
                    leading={<IconWell tone="mint"><Package aria-hidden="true" className="size-5" strokeWidth={1.75} /></IconWell>}
                    title={request.siteName}
                    detail={request.lines.map((line) => line.itemName).join(", ")}
                    meta={`${request.lines.length} ${request.lines.length === 1 ? "item" : "items"} · Approved ${relativeTime(request.approvedAt)}`}
                    badge={<DashboardStatusBadge label="Approved" />}
                    onClick={() => openSection("supplies", "request", request.id)}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </SectionBody>
      </DashboardSection>

      <div className="grid min-w-0 items-stretch gap-3 md:gap-4 lg:grid-cols-2">
        <DashboardSection
          className="h-full"
          header={(
            <DashboardSectionHeader
              icon={Package}
              title="Supply catalogue"
              actionLabel="View all"
              onAction={() => onSection("catalogue")}
              className="mb-0"
            />
          )}
        >
          <SectionBody
            status={dashboard.status}
            errorTitle="Supply catalogue could not be loaded"
            empty={data !== null && data.catalogue.length === 0}
            emptyText="No supply catalogue items."
            loadingRows={3}
            onRetry={retry}
          >
            {data !== null && data.catalogue.length > 0 ? (
              <ul className="flex min-w-0 flex-col gap-2">
                {data.catalogue.map((item) => (
                  <li key={item.id}>
                    <DashboardListItem
                      leading={<IconWell tone="blue"><Package aria-hidden="true" className="size-5" strokeWidth={1.75} /></IconWell>}
                      title={item.itemName}
                      detail={[item.category, item.unitOfMeasure].filter(Boolean).join(" · ")}
                      badge={<DashboardStatusBadge label={item.isActive ? "Active" : "Inactive"} tone={item.isActive ? "green" : "slate"} />}
                      onClick={() => openSection("catalogue", "item", item.id)}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionBody>
          <Button type="button" className="mt-3 w-full rounded-xl" onClick={() => onSection("catalogue")}>
            <PackagePlus aria-hidden="true" className="size-4" />
            Add supply item
          </Button>
        </DashboardSection>

        <DashboardSection
          className="h-full"
          header={(
            <DashboardSectionHeader
              icon={Users}
              title="Staff invitations"
              actionLabel="View all"
              onAction={() => onSection("employees")}
              className="mb-0"
            />
          )}
        >
          <SectionBody
            status={dashboard.status}
            errorTitle="Staff invitations could not be loaded"
            empty={data !== null && data.invitations.length === 0}
            emptyText="No recent staff invitations."
            loadingRows={3}
            onRetry={retry}
          >
            {data !== null && data.invitations.length > 0 ? (
              <ul className="flex min-w-0 flex-col gap-2">
                {data.invitations.map((invitation) => (
                  <li key={invitation.id}>
                    <DashboardListItem
                      leading={(
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-overview-lavender text-xs font-semibold text-overview-lavender-icon">
                          {initials(invitation.email)}
                        </span>
                      )}
                      title={invitation.email}
                      detail={`${invitation.role} · ${relativeTime(invitation.createdAt)}`}
                      badge={<DashboardStatusBadge label={titleCase(invitation.status)} tone={invitationTone(invitation.status)} />}
                      onClick={() => onSection("employees")}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionBody>
          <Button type="button" className="mt-3 w-full rounded-xl" onClick={() => onSection("employees")}>
            <UserPlus aria-hidden="true" className="size-4" />
            Invite staff
          </Button>
        </DashboardSection>
      </div>

      <DashboardSection
        header={<DashboardSectionHeader icon={ChartNoAxesColumn} title="Quick stats" className="mb-0" />}
      >
        {dashboard.status === "error" ? (
          <AnnouncementBanner variant="error" title="Quick stats could not be loaded" description="Try again." action={{ label: "Try again", onClick: retry }} />
        ) : (
          <div className="grid min-w-0 grid-cols-2 gap-2.5 md:grid-cols-4">
            <DashboardStatCard
              label="Approved today"
              icon={PackageCheck}
              tone="mint"
              value={data?.approvedToday ?? null}
              error={false}
              onClick={() => onSection("supplies")}
            />
            <DashboardStatCard
              label="Active supply items"
              icon={Package}
              tone="blue"
              value={data?.activeItems ?? null}
              error={false}
              onClick={() => onSection("catalogue")}
            />
            <DashboardStatCard
              label="Pending invitations"
              icon={Mail}
              tone="cream"
              value={data?.pendingInvitations ?? null}
              error={false}
              onClick={() => onSection("employees")}
            />
            <DashboardStatCard
              label="New notifications"
              icon={Bell}
              tone="lavender"
              value={data?.unreadNotifications ?? null}
              error={false}
              onClick={() => onSection("account")}
            />
          </div>
        )}
      </DashboardSection>

      <DashboardSection
        header={<DashboardSectionHeader icon={Clock3} title="Recent activity" className="mb-0" />}
      >
        <SectionBody
          status={dashboard.status}
          errorTitle="Recent activity could not be loaded"
          empty={data !== null && data.activity.length === 0}
          emptyText="No recent activity."
          loadingRows={3}
          onRetry={retry}
        >
          {data !== null && data.activity.length > 0 ? (
            <ul className="flex min-w-0 flex-col gap-2">
              {data.activity.map((item) => {
                const visual = activityVisual(item);
                return (
                  <li key={item.id}>
                    <DashboardListItem
                      leading={<IconWell tone={visual.tone}>{visual.icon}</IconWell>}
                      title={item.title}
                      detail={`${item.detail} · ${relativeTime(item.at)}`}
                      onClick={() => onSection(item.section)}
                    />
                  </li>
                );
              })}
            </ul>
          ) : null}
        </SectionBody>
      </DashboardSection>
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

function IconWell({ tone, children }: { tone: "mint" | "blue" | "cream" | "lavender"; children: ReactNode }) {
  const className = tone === "blue"
    ? "bg-overview-blue text-overview-blue-icon"
    : tone === "cream"
      ? "bg-overview-cream text-warning"
      : tone === "lavender"
        ? "bg-overview-lavender text-overview-lavender-icon"
        : "bg-overview-icon text-primary";
  return <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${className}`}>{children}</span>;
}

function activityVisual(item: Activity): { tone: "mint" | "blue" | "cream" | "lavender"; icon: ReactNode } {
  if (item.section === "employees") {
    return { tone: "lavender", icon: <UserPlus aria-hidden="true" className="size-5" strokeWidth={1.75} /> };
  }
  if (item.section === "catalogue") {
    return { tone: "blue", icon: <Package aria-hidden="true" className="size-5" strokeWidth={1.75} /> };
  }
  if (item.section === "messages") {
    return { tone: "lavender", icon: <MessageSquare aria-hidden="true" className="size-5" strokeWidth={1.75} /> };
  }
  if (item.title.toLowerCase().includes("approved")) {
    return { tone: "mint", icon: <CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.75} /> };
  }
  return { tone: "mint", icon: <PackageCheck aria-hidden="true" className="size-5" strokeWidth={1.75} /> };
}

function invitationTone(status: Invitation["status"]): "green" | "amber" | "slate" {
  if (status === "ACCEPTED") return "green";
  if (status === "PENDING") return "amber";
  return "slate";
}

function countLabel(value: number | undefined, singular: string, plural: string, fallback: string): string {
  if (value === undefined) return fallback;
  return `${value} ${value === 1 ? singular : plural}`;
}

function initials(email: string): string {
  const local = email.split("@")[0] ?? "";
  return local.slice(0, 2).toUpperCase() || "IN";
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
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
    const response = await fetch(`${shell.apiBaseUrl}/dashboard/reception`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
    const payload = (await response.json()) as Partial<Dashboard> & { outcome?: unknown };
    if (payload.outcome !== "listed" || !Array.isArray(payload.approvedRequests) || !Array.isArray(payload.catalogue) || !Array.isArray(payload.invitations) || !Array.isArray(payload.activity)) {
      return { status: "error" };
    }
    return {
      status: "ready",
      data: {
        approvedToday: numberValue(payload.approvedToday),
        activeItems: numberValue(payload.activeItems),
        pendingInvitations: numberValue(payload.pendingInvitations),
        unreadNotifications: numberValue(payload.unreadNotifications),
        unreadMessages: numberValue(payload.unreadMessages),
        approvedRequests: payload.approvedRequests,
        catalogue: payload.catalogue,
        invitations: payload.invitations,
        activity: payload.activity,
      },
    };
  } catch {
    return { status: "error" };
  }
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
