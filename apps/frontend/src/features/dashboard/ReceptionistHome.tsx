import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  ChevronRight,
  CircleCheck,
  Clock3,
  Mail,
  MessageSquare,
  Package,
  PackageCheck,
  UserPlus,
  Users,
} from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { PageNotificationHost } from "../shell/page-notification";
import { shell } from "../../shell";
import type { WorkspaceSection } from "../shell/RoleWorkspace";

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

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5 pb-2">
      <header>
        <h1 className="text-[22px] font-semibold tracking-tight text-[#0F172A] md:text-2xl">{hello}, {name}!</h1>
        <p className="mt-1 text-sm text-[#64748B]">Here's what's happening today.</p>
      </header>
      <PageNotificationHost />

      <section aria-label="Quick actions" className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        <QuickActionCard title="Approved requests" description={countLabel(data?.approvedToday, "approved today", "approved today", "Approved today")} icon={PackageCheck} tone="mint" onClick={() => onSection("supplies")} />
        <QuickActionCard title="Supply catalogue" description={countLabel(data?.activeItems, "active item", "active items", "Active items")} icon={Package} tone="blue" onClick={() => onSection("catalogue")} />
        <QuickActionCard title="Invite staff" description="Cleaner or supervisor" icon={UserPlus} tone="amber" onClick={() => onSection("employees")} />
        <QuickActionCard title="Messages" description={countLabel(data?.unreadMessages, "unread conversation", "unread conversations", "Unread messages")} icon={MessageSquare} tone="purple" onClick={() => onSection("messages")} />
      </section>

      {dashboard.status === "error" ? (
        <AnnouncementBanner variant="error" title="Dashboard could not be loaded" description="Try again." action={{ label: "Try again", onClick: () => setReloadKey((value) => value + 1) }} />
      ) : null}

      <section className="min-w-0">
        <SectionHeader icon={PackageCheck} title="Approved supply requests" actionLabel="View all" onAction={() => onSection("supplies")} />
        {dashboard.status === "loading" ? <PreviewSkeleton /> : null}
        {data !== null && data.approvedRequests.length === 0 ? <EmptyState text="No approved supply requests yet." /> : null}
        {data !== null && data.approvedRequests.length > 0 ? (
          <ul className="flex min-w-0 flex-col gap-2">
            {data.approvedRequests.map((request) => (
              <li key={request.id}>
                <PreviewButton onClick={() => onSection("supplies")}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#009E60]">
                    <Package aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#0F172A]">{request.siteName}</span>
                    <span className="block truncate text-xs text-[#64748B]">{request.lines.map((line) => line.itemName).join(", ")}</span>
                    <span className="block text-xs text-[#64748B]">{request.lines.length} {request.lines.length === 1 ? "item" : "items"} · Approved {relativeTime(request.approvedAt)}</span>
                  </span>
                  <StatusPill label="Approved" />
                </PreviewButton>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <section className="min-w-0">
          <SectionHeader icon={Package} title="Supply catalogue" actionLabel="View all" onAction={() => onSection("catalogue")} />
          {dashboard.status === "loading" ? <PreviewSkeleton rows={2} /> : null}
          {data !== null && data.catalogue.length === 0 ? <EmptyState text="No supply items found." /> : null}
          {data !== null && data.catalogue.length > 0 ? (
            <ul className="flex min-w-0 flex-col gap-2">
              {data.catalogue.map((item) => (
                <li key={item.id}>
                  <PreviewButton onClick={() => onSection("catalogue")}>
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#DBEAFE] text-[#1D4ED8]">
                      <Package aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[#0F172A]">{item.itemName}</span>
                      <span className="block truncate text-xs text-[#64748B]">{[item.category, item.unitOfMeasure].filter(Boolean).join(" · ")}</span>
                    </span>
                    <StatusPill label={item.isActive ? "Active" : "Inactive"} tone={item.isActive ? "green" : "slate"} />
                  </PreviewButton>
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#009E60] px-4 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={() => onSection("catalogue")}>
            <Package aria-hidden="true" className="size-4" />
            Add supply item
          </button>
        </section>

        <section className="min-w-0">
          <SectionHeader icon={Users} title="Staff invitations" actionLabel="View all" onAction={() => onSection("employees")} />
          {dashboard.status === "loading" ? <PreviewSkeleton rows={2} /> : null}
          {data !== null && data.invitations.length === 0 ? <EmptyState text="No staff invitations yet." /> : null}
          {data !== null && data.invitations.length > 0 ? (
            <ul className="flex min-w-0 flex-col gap-2">
              {data.invitations.map((invitation) => (
                <li key={invitation.id}>
                  <PreviewButton onClick={() => onSection("employees")}>
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#E0E7FF] text-xs font-semibold text-[#3730A3]">{initials(invitation.email)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[#0F172A]">{invitation.email}</span>
                      <span className="block truncate text-xs text-[#64748B]">{invitation.role} · {relativeTime(invitation.createdAt)}</span>
                    </span>
                    <StatusPill label={titleCase(invitation.status)} tone={invitation.status === "ACCEPTED" ? "green" : invitation.status === "PENDING" ? "amber" : "slate"} />
                  </PreviewButton>
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#009E60] px-4 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={() => onSection("employees")}>
            <UserPlus aria-hidden="true" className="size-4" />
            Invite staff
          </button>
        </section>
      </div>

      <section className="min-w-0">
        <SectionHeader icon={Clock3} title="Quick stats" />
        <div className="grid min-w-0 grid-cols-2 gap-2.5 md:grid-cols-4">
          <StatCard label="Approved today" icon={PackageCheck} value={data?.approvedToday ?? null} error={dashboard.status === "error"} onClick={() => onSection("supplies")} />
          <StatCard label="Active supply items" icon={Package} value={data?.activeItems ?? null} error={dashboard.status === "error"} onClick={() => onSection("catalogue")} />
          <StatCard label="Pending invitations" icon={Mail} value={data?.pendingInvitations ?? null} error={dashboard.status === "error"} onClick={() => onSection("employees")} />
          <StatCard label="New notifications" icon={Bell} value={data?.unreadNotifications ?? null} error={dashboard.status === "error"} onClick={() => onSection("account")} />
        </div>
      </section>

      <section className="min-w-0">
        <SectionHeader icon={Clock3} title="Recent activity" />
        {dashboard.status === "loading" ? <PreviewSkeleton rows={3} /> : null}
        {data !== null && data.activity.length === 0 ? <EmptyState text="No recent activity." /> : null}
        {data !== null && data.activity.length > 0 ? (
          <ul className="flex min-w-0 flex-col gap-2">
            {data.activity.map((item) => (
              <li key={item.id}>
                <PreviewButton onClick={() => onSection(item.section)}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857]">
                    <CircleCheck aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#0F172A]">{item.title}</span>
                    <span className="block truncate text-xs text-[#64748B]">{item.detail} · {relativeTime(item.at)}</span>
                  </span>
                </PreviewButton>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function QuickActionCard({
  title,
  description,
  icon: Icon,
  tone,
  onClick,
}: {
  title: string;
  description: string;
  icon: typeof Package;
  tone: "mint" | "blue" | "amber" | "purple";
  onClick: () => void;
}) {
  const tones = {
    mint: "bg-[#ECFDF5] text-[#047857]",
    blue: "bg-[#EFF6FF] text-[#1D4ED8]",
    amber: "bg-[#FFFBEB] text-[#B45309]",
    purple: "bg-[#F5F3FF] text-[#6D28D9]",
  };
  return (
    <button type="button" className={`flex min-h-[92px] min-w-0 items-center gap-3 rounded-2xl border border-transparent px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${tones[tone]}`} onClick={onClick}>
      <Icon aria-hidden="true" className="size-6 shrink-0" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[#0F172A]">{title}</span>
        <span className="block text-xs leading-4 text-[#64748B]">{description}</span>
      </span>
    </button>
  );
}

function SectionHeader({ icon: Icon, title, actionLabel, onAction }: { icon: typeof Package; title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
        <Icon aria-hidden="true" className="size-4" />
        {title}
      </h2>
      {actionLabel !== undefined && onAction !== undefined ? (
        <button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[#009E60] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={onAction}>
          {actionLabel}
          <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

function PreviewButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={onClick}>
      {children}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#64748B]" />
    </button>
  );
}

function StatusPill({ label, tone = "green" }: { label: string; tone?: "green" | "amber" | "slate" }) {
  const className = tone === "amber" ? "bg-[#FEF3C7] text-[#B45309]" : tone === "slate" ? "bg-[#F1F5F9] text-[#475569]" : "bg-[#D1FAE5] text-[#047857]";
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${className}`}>{label}</span>;
}

function StatCard({ label, icon: Icon, value, error, onClick }: { label: string; icon: typeof Package; value: number | null; error: boolean; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-[88px] flex-col items-start rounded-2xl border border-[#E2E8F0] bg-white px-3 py-3 text-left shadow-sm focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={onClick}>
      <Icon aria-hidden="true" className="size-4 text-[#009E60]" />
      <span className="mt-2 text-xl font-semibold text-[#0F172A]">{error ? "—" : value === null ? "…" : value}</span>
      <span className="text-xs text-[#64748B]">{label}</span>
    </button>
  );
}

function PreviewSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => <div key={index} className="h-[68px] animate-pulse rounded-2xl bg-slate-200/70" />)}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <p role="status" className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white px-4 py-5 text-sm text-[#64748B]">{text}</p>;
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
