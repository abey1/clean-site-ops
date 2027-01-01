import type { LucideIcon } from "lucide-react";
import { Building2, ChevronRight, MapPin } from "lucide-react";
import type { ReactNode } from "react";

import { SiteStatusBadge } from "../sites/site-board";

export function IllustratedWelcomeBanner({
  greeting,
  name,
  description,
  illustrationSrc,
}: {
  greeting: string;
  name: string;
  description: string;
  illustrationSrc: string;
}) {
  return (
    <header className="relative overflow-hidden rounded-2xl border border-overview-mint-border bg-overview-banner px-4 pt-4 pb-1 md:min-h-[11.25rem] md:px-5 md:py-5">
      <div className="relative z-10 max-w-full md:max-w-[42%]">
        <h1 className="text-[1.65rem] leading-tight font-bold tracking-tight text-foreground md:text-[1.85rem]">
          <span className="block">{greeting},</span>
          <span className="block break-words">{name}!</span>
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <img
        src={illustrationSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="dashboard-welcome-illustration pointer-events-none relative mt-2 ml-auto block h-auto w-full object-contain object-right-bottom select-none md:absolute md:right-0 md:bottom-0 md:mt-0 md:w-[min(56%,36rem)]"
      />
    </header>
  );
}

export function DashboardSection({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex min-w-0 flex-col rounded-2xl border border-border bg-card p-3 md:p-4 ${className}`}>
      {children}
    </section>
  );
}

export function DashboardSectionHeader({
  icon: Icon,
  title,
  actionLabel,
  onAction,
}: {
  icon: LucideIcon;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-foreground">
        <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
        <span className="truncate">{title}</span>
      </h2>
      {actionLabel !== undefined && onAction !== undefined ? (
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={onAction}
        >
          {actionLabel}
          <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

const QUICK_ACTION_TONES = {
  mint: "border-overview-mint-border bg-overview-mint text-primary hover:bg-overview-icon",
  blue: "border-overview-blue-border bg-overview-blue text-overview-blue-icon hover:bg-info-soft",
  cream: "border-overview-cream-border bg-overview-cream text-warning hover:bg-warning-soft",
  lavender: "border-overview-lavender-border bg-overview-lavender text-overview-lavender-icon hover:bg-overview-lavender",
} as const;

export function QuickActionCard({
  title,
  description,
  icon: Icon,
  tone,
  onClick,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  tone: keyof typeof QUICK_ACTION_TONES;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex min-h-[4.5rem] min-w-0 items-center gap-3 rounded-[14px] border px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:opacity-90 ${QUICK_ACTION_TONES[tone]}`}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-xs break-words text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}

export function DashboardSiteCard({
  name,
  address,
  status,
  onClick,
}: {
  name: string;
  address: string;
  status: "DRAFT" | "ACTIVE" | "INACTIVE";
  onClick: () => void;
}) {
  const tone = status === "ACTIVE"
    ? "border-overview-mint-border bg-overview-mint"
    : status === "INACTIVE"
      ? "border-destructive-soft-border bg-destructive-soft"
      : "border-border bg-card";
  const iconTone = status === "INACTIVE" ? "bg-destructive-soft text-destructive" : "bg-overview-icon text-primary";
  return (
    <button
      type="button"
      className={`flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[14px] border px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${tone}`}
      onClick={onClick}
    >
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
        <Building2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold break-words text-foreground">{name}</span>
        <span className="mt-0.5 flex items-start gap-1 text-xs text-muted-foreground">
          <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span className="break-words">{address}</span>
        </span>
      </span>
      <span className="shrink-0">
        <SiteStatusBadge status={status} />
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function DashboardStatCard({
  label,
  icon: Icon,
  value,
  error,
  tone = "green",
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  value: number | null;
  error: boolean;
  tone?: "green" | "orange";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-[5.75rem] min-w-0 flex-col items-start rounded-[14px] border border-border bg-card px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none hover:bg-surface-subtle"
      onClick={onClick}
    >
      <Icon aria-hidden="true" className={`size-5 ${tone === "orange" ? "text-warning" : "text-primary"}`} strokeWidth={1.75} />
      <span className="mt-2 text-2xl font-bold tracking-tight text-foreground">{error ? "—" : value === null ? "…" : value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </button>
  );
}

export function DashboardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-[4.25rem] animate-pulse rounded-[14px] bg-secondary-hover" />
      ))}
    </div>
  );
}

export function DashboardEmptyState({ text }: { text: string }) {
  return <p className="rounded-[14px] border border-dashed border-border bg-surface-subtle px-4 py-5 text-sm text-muted-foreground">{text}</p>;
}
