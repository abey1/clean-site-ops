import type { LucideIcon } from "lucide-react";
import { Hash } from "lucide-react";
import type { ReactNode } from "react";

export type EntityIllustrationVariant = "sites";
export type EntityHeaderTheme = "mint";

export function EntityIcon({
  icon: Icon,
}: {
  icon: LucideIcon;
}) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-overview-icon text-primary md:size-[4.25rem]">
      <Icon aria-hidden="true" className="size-6 md:size-8" strokeWidth={1.75} />
    </span>
  );
}

export function AssignmentBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-overview-assigned px-2 py-0.5 text-[11px] font-semibold text-overview-assigned-foreground">
      {label}
    </span>
  );
}

export function SiteCodeBadge({ code }: { code: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">
      <Hash aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
      <span>Code:</span>
      <span className="break-all font-medium text-overview-code-foreground">{code}</span>
    </span>
  );
}

export function EntityHeader({
  icon,
  title,
  badge,
  metadata,
  extra,
  actions,
  illustrationSrc,
  illustration = true,
  illustrationVariant = "sites",
  theme = "mint",
}: {
  icon: LucideIcon;
  title: string;
  badge?: ReactNode;
  metadata?: ReactNode;
  extra?: ReactNode;
  actions?: ReactNode;
  illustrationSrc?: string | undefined;
  illustration?: boolean | undefined;
  illustrationVariant?: EntityIllustrationVariant | undefined;
  theme?: EntityHeaderTheme | undefined;
}) {
  const showIllustration = illustration && illustrationSrc !== undefined && illustrationSrc !== "";
  const hasActions = actions !== undefined && actions !== null;
  return (
    <header
      data-entity-theme={theme}
      data-illustration-variant={illustrationVariant}
      className={`@container relative max-w-full overflow-visible rounded-2xl border border-overview-mint-border bg-overview-banner px-4 py-4 sm:px-5 sm:py-5 ${showIllustration ? "min-h-[10.5rem] md:min-h-[11.25rem]" : ""}`}
    >
      {showIllustration ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          <img
            src={illustrationSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="entity-header-illustration pointer-events-none absolute right-0 bottom-0 h-auto w-[min(34%,8.75rem)] object-contain object-right-bottom select-none @min-[32rem]:w-[min(46%,36rem)]"
          />
        </div>
      ) : null}
      <div className={`relative z-10 flex min-w-0 items-start gap-3 md:gap-4 ${showIllustration ? "pr-[min(32%,8.5rem)] @min-[32rem]:pr-[min(40%,20rem)]" : ""} ${hasActions ? "@min-[32rem]:pr-[min(44%,22rem)]" : ""}`}>
        <EntityIcon icon={icon} />
        <div aria-hidden="true" className="mt-1 hidden w-px shrink-0 self-stretch bg-overview-mint-border @min-[32rem]:block" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="min-w-0 max-w-full break-words text-xl leading-snug font-semibold text-foreground md:text-2xl">{title}</h2>
            {badge ? <div className="shrink-0">{badge}</div> : null}
          </div>
          {metadata ? (
            <div className="mt-2 flex min-w-0 flex-col items-start gap-1.5 text-sm text-muted-foreground">
              {metadata}
            </div>
          ) : null}
          {extra}
        </div>
      </div>
      {hasActions ? (
        <div className="relative z-20 mt-3 flex max-w-full flex-wrap items-center justify-end gap-2 @min-[32rem]:absolute @min-[32rem]:top-4 @min-[32rem]:right-4 @min-[32rem]:mt-0">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
