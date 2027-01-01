import type { LucideIcon } from "lucide-react";
import { Building2, Check, ChevronRight, Search } from "lucide-react";
import type { ReactNode } from "react";

import { Input } from "@/components/ui/input";

export function SiteSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative min-w-0 flex-1 basis-[12rem]">
      <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
      <Input aria-label="Search sites" className="pl-9" placeholder="Search sites..." value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

export function SiteFilterSelect({
  label,
  icon: Icon,
  value,
  onChange,
  children,
}: {
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="relative">
      <Icon aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
      <select
        aria-label={label}
        className="h-11 rounded-md border border-border bg-card py-0 pr-3 pl-9 text-sm text-foreground"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

export function SiteSelectionCard({
  name,
  location,
  badge,
  meta,
  selected,
  showChevron = false,
  onClick,
}: {
  name: string;
  location: string;
  badge?: ReactNode;
  meta: ReactNode;
  selected: boolean;
  showChevron?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex w-full min-w-0 max-w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${selected ? "border-overview-mint-border bg-overview-mint" : "border-border bg-card hover:bg-secondary-hover"}`}
      aria-current={selected ? "true" : undefined}
      onClick={onClick}
    >
      <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg bg-overview-icon text-primary">
        <Building2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className={`truncate text-sm text-foreground ${selected ? "font-semibold" : "font-medium"}`}>{name}</span>
          {badge}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{location}</span>
        <span className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">{meta}</span>
      </span>
      {showChevron ? <ChevronRight aria-hidden="true" className="mt-2 size-4 shrink-0 text-muted-foreground" /> : null}
    </button>
  );
}

export function SiteDetailTabs<T extends string>({
  tabs,
  current,
  label,
  onChange,
}: {
  tabs: Array<{ id: T; label: string; shortLabel: string; icon: LucideIcon }>;
  current: T;
  label: string;
  onChange: (tab: T) => void;
}) {
  return (
    <div className="site-detail-tabs -mx-4 flex gap-1 overflow-x-auto border-b border-border bg-card px-2 py-1 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0" role="tablist" aria-label={label}>
      {tabs.map((item) => {
        const Icon = item.icon;
        const selected = current === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={`flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1.5 text-[11px] font-medium md:min-h-0 md:flex-none md:flex-row md:rounded-lg md:px-3 md:py-2 md:text-sm ${selected ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground hover:bg-secondary-hover hover:text-foreground"}`}
            onClick={() => onChange(item.id)}
          >
            <Icon aria-hidden="true" className="size-5 md:hidden" />
            <span className="md:hidden">{item.shortLabel}</span>
            <span className="hidden md:inline">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SiteStatusBadge({
  status,
}: {
  status: "DRAFT" | "ACTIVE" | "INACTIVE";
}) {
  const tone = status === "ACTIVE"
    ? "bg-overview-assigned text-overview-assigned-foreground"
    : status === "DRAFT"
      ? "bg-warning-soft text-warning-foreground"
      : "bg-destructive-soft text-destructive";
  const label = status === "ACTIVE" ? "Active" : status === "DRAFT" ? "Draft" : "Inactive";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>
      {status === "ACTIVE" ? <Check aria-hidden="true" className="size-3" strokeWidth={2.25} /> : null}
      {label}
    </span>
  );
}

export function SiteEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-border bg-card px-4 py-6">
      <span className="inline-flex size-10 items-center justify-center rounded-xl bg-overview-mint text-primary">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="text-sm text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}
