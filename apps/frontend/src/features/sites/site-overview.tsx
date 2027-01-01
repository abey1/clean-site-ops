import type { LucideIcon } from "lucide-react";
import { ChevronRight, Info, Zap } from "lucide-react";
import type { ReactNode } from "react";

export type SummaryTone = "mint" | "blue" | "cream" | "lavender";

const SUMMARY_TONES: Record<SummaryTone, string> = {
  mint: "border-overview-mint-border bg-overview-mint text-primary",
  blue: "border-overview-blue-border bg-overview-blue text-overview-blue-icon",
  cream: "border-overview-cream-border bg-overview-cream text-primary",
  lavender: "border-overview-lavender-border bg-overview-lavender text-overview-lavender-icon",
};

export function OverviewSummaryCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  tone: SummaryTone;
}) {
  return (
    <article className={`flex h-full min-h-[108px] flex-col rounded-2xl border p-3 ${SUMMARY_TONES[tone]}`}>
      <span className="inline-flex size-9 items-center justify-center rounded-xl bg-card/80">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <p className="mt-3 text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 break-words text-sm font-semibold text-foreground">{value}</p>
    </article>
  );
}

export type SiteInfoField = {
  id: string;
  icon: LucideIcon;
  label: string;
  value: string;
  className: string;
};

export function SiteInfoPanel({ fields }: { fields: SiteInfoField[] }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-overview-mint-border bg-card shadow-card">
      <h3 className="flex items-center gap-2 bg-overview-mint px-4 py-3 text-sm font-semibold text-foreground">
        <Info aria-hidden="true" className="size-5 text-primary" />
        Site information
      </h3>
      <dl className="grid md:grid-cols-2">
        {fields.map((field) => {
          const Icon = field.icon;
          return (
            <div key={field.id} className={`flex items-start gap-3 border-b border-border px-4 py-3 last:border-b-0 ${field.className}`}>
              <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">{field.label}</dt>
                <dd className="break-words text-sm font-semibold text-foreground">{field.value}</dd>
              </div>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function SiteActionButton({
  icon: Icon,
  label,
  disabled,
  detail,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean | undefined;
  detail?: string | undefined;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left hover:bg-secondary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 md:min-h-[88px] md:flex-col md:items-start md:justify-center md:gap-2"
    >
      <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{label}</span>
        {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground md:hidden" />
    </button>
  );
}

export function SiteActionsPanel({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Zap aria-hidden="true" className="size-5 text-primary" />
        Site actions
      </h3>
      <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">{children}</div>
    </section>
  );
}

export function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className="h-24 animate-pulse rounded-2xl bg-surface-subtle" />
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-4">
        <div className="h-28 animate-pulse rounded-2xl bg-surface-subtle" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-subtle" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-subtle" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-subtle" />
      </div>
      <div className="h-40 animate-pulse rounded-2xl bg-surface-subtle" />
    </div>
  );
}

export function SiteHeaderArt() {
  return (
    <svg aria-hidden="true" viewBox="0 0 160 72" className="pointer-events-none hidden h-16 w-36 shrink-0 text-primary/25 lg:block">
      <path fill="currentColor" d="M18 58V28l16-10 16 10v30H18Zm8-8h8v8h-8v-8Zm28 8V22l22-12 22 12v36H54Zm10-10h10v10H64V48Zm36 10V34l14-8 14 8v24H100Zm8-8h8v8h-8v-8Z" />
      <path fill="currentColor" d="M8 60h144v4H8z" opacity="0.7" />
    </svg>
  );
}
