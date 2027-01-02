import type { LucideIcon } from "lucide-react";
import { Building2, ChevronRight, MapPin } from "lucide-react";
import type { ReactNode } from "react";

import { SiteStatusBadge } from "../sites/site-board";

export function IllustratedWelcomeBanner({
  greeting,
  name,
  description,
  illustrationSrc,
  greetingLayout = "stacked",
  contentClassName,
  illustrationClassName,
  bannerClassName,
}: {
  greeting: string;
  name: string;
  description: string;
  illustrationSrc: string;
  greetingLayout?: "stacked" | "inline";
  contentClassName?: string;
  illustrationClassName?: string;
  bannerClassName?: string;
}) {
  return (
    <header className={`relative overflow-hidden rounded-2xl border border-overview-mint-border bg-overview-banner px-4 pt-4 pb-1 md:min-h-[11.25rem] md:px-5 md:py-5 ${bannerClassName ?? ""}`}>
      <div className={`relative z-10 max-w-full md:max-w-[42%] ${contentClassName ?? ""}`}>
        <h1 className="text-[1.65rem] leading-tight font-bold tracking-tight text-foreground md:text-[1.85rem]">
          {greetingLayout === "inline" ? (
            <span className="break-words">{greeting}, {name}!</span>
          ) : (
            <>
              <span className="block">{greeting},</span>
              <span className="block break-words">{name}!</span>
            </>
          )}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <img
        src={illustrationSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={illustrationClassName ?? "dashboard-welcome-illustration pointer-events-none relative mt-2 ml-auto block h-auto w-full object-contain object-right-bottom select-none md:absolute md:right-0 md:bottom-0 md:mt-0 md:w-[min(56%,36rem)]"}
      />
    </header>
  );
}

export function DashboardSection({
  children,
  className = "",
  header,
}: {
  children: ReactNode;
  className?: string;
  header?: ReactNode;
}) {
  if (header === undefined) {
    return (
      <section className={`flex min-w-0 flex-col rounded-2xl border border-border bg-card p-3 md:p-4 ${className}`}>
        {children}
      </section>
    );
  }
  return (
    <section className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card ${className}`}>
      <div className="border-b border-overview-mint-border bg-overview-mint px-3 py-1 md:px-4">
        {header}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 md:p-4">
        {children}
      </div>
    </section>
  );
}

export function DashboardSectionHeader({
  icon: Icon,
  title,
  actionLabel,
  onAction,
  className = "",
}: {
  icon: LucideIcon;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}) {
  return (
    <div className={`mb-3 flex items-center justify-between gap-3 ${className}`}>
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
  showChevron = false,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  tone: keyof typeof QUICK_ACTION_TONES;
  onClick: () => void;
  showChevron?: boolean;
}) {
  return (
    <button
      type="button"
      className={`flex min-h-[4.5rem] min-w-0 items-center gap-3 rounded-[14px] border px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:opacity-90 ${QUICK_ACTION_TONES[tone]}`}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-xs break-words text-muted-foreground">{description}</span>
      </span>
      {showChevron ? <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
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

const STAT_CARD_TONES = {
  green: "border-border bg-card hover:bg-surface-subtle",
  orange: "border-border bg-card hover:bg-surface-subtle",
  mint: "border-overview-mint-border bg-overview-mint hover:bg-overview-icon",
  blue: "border-overview-blue-border bg-overview-blue hover:bg-info-soft",
  cream: "border-overview-cream-border bg-overview-cream hover:bg-warning-soft",
  lavender: "border-overview-lavender-border bg-overview-lavender hover:bg-overview-lavender",
} as const;

const STAT_ICON_TONES = {
  green: "text-primary",
  orange: "text-warning",
  mint: "text-primary",
  blue: "text-overview-blue-icon",
  cream: "text-warning",
  lavender: "text-overview-lavender-icon",
} as const;

export function DashboardStatCard({
  label,
  icon: Icon,
  value,
  error,
  tone = "green",
  display,
  detail,
  compact = false,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  value: number | null;
  error: boolean;
  tone?: keyof typeof STAT_CARD_TONES;
  display?: string | undefined;
  detail?: string | undefined;
  compact?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex min-w-0 flex-col items-start rounded-[14px] border text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${compact ? "min-h-[6.5rem] px-2.5 py-2.5" : "min-h-[5.75rem] px-3 py-3"} ${STAT_CARD_TONES[tone]}`}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className={`size-5 ${STAT_ICON_TONES[tone]}`} strokeWidth={1.75} />
      <span className={`mt-2 font-bold tracking-tight text-foreground ${compact ? "text-xl" : "text-2xl"}`}>{error ? "—" : display ?? (value === null ? "…" : value)}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
      {detail !== undefined && detail !== "" ? <span className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{detail}</span> : null}
    </button>
  );
}

export function DashboardListItem({
  leading,
  title,
  detail,
  meta,
  badge,
  onClick,
}: {
  leading: ReactNode;
  title: string;
  detail?: string;
  meta?: string;
  badge?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[14px] border border-border bg-card px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none hover:bg-surface-subtle"
      onClick={onClick}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold break-words text-foreground">{title}</span>
        {detail !== undefined && detail !== "" ? <span className="mt-0.5 block text-xs break-words text-muted-foreground">{detail}</span> : null}
        {meta !== undefined && meta !== "" ? <span className="mt-0.5 block text-xs break-words text-muted-foreground">{meta}</span> : null}
      </span>
      {badge !== undefined ? <span className="shrink-0">{badge}</span> : null}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function DashboardStatusBadge({
  label,
  tone = "green",
}: {
  label: string;
  tone?: "green" | "amber" | "slate" | "red";
}) {
  const className = tone === "amber"
    ? "bg-warning-soft text-warning-foreground"
    : tone === "slate"
      ? "bg-overview-code text-overview-code-foreground"
      : tone === "red"
        ? "bg-destructive-soft text-destructive"
        : "bg-overview-assigned text-overview-assigned-foreground";
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${className}`}>{label}</span>;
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
