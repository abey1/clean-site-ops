import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type EntityIllustrationVariant = "sites";
export type EntityHeaderTheme = "mint";

const illustrationSize: Record<EntityIllustrationVariant, string> = {
  sites: "w-[clamp(6.5rem,28cqw,7.5rem)] md:w-[clamp(7.5rem,20cqw,11rem)]",
};

const illustrationReserve: Record<EntityIllustrationVariant, string> = {
  sites: "md:pr-[clamp(9.25rem,27cqw,13.25rem)]",
};

const metadataReserve: Record<EntityIllustrationVariant, string> = {
  sites: "pr-[clamp(6.25rem,32cqw,7.5rem)] md:pr-0",
};

export function EntityIcon({
  icon: Icon,
}: {
  icon: LucideIcon;
}) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-overview-icon text-primary md:size-12">
      <Icon aria-hidden="true" className="size-[1.375rem] md:size-6" strokeWidth={1.75} />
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
    <span className="inline-flex max-w-full items-baseline gap-1 rounded-md bg-overview-code px-2 py-0.5 text-xs text-muted-foreground">
      <span>Code:</span>
      <span className="truncate font-medium text-overview-code-foreground">{code}</span>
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
    <header data-entity-theme={theme} className={`@container relative max-w-full overflow-visible rounded-2xl border border-overview-mint-border bg-overview-mint px-3 py-2.5 sm:px-4 sm:py-3 ${showIllustration ? (hasActions ? "md:min-h-[9.25rem]" : "md:min-h-[5.5rem] lg:min-h-[6rem]") : ""}`}>
      <div className="relative min-w-0 overflow-hidden rounded-2xl">
        <div className={`relative z-10 flex min-w-0 items-start gap-2.5 sm:gap-3 ${showIllustration || hasActions ? (hasActions ? "md:pr-[clamp(16.5rem,42cqw,19.5rem)]" : illustrationReserve[illustrationVariant]) : ""}`}>
          <EntityIcon icon={icon} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1">
              <h2 className="min-w-0 max-w-full break-words text-lg leading-snug font-semibold text-foreground sm:flex-1 sm:text-xl">{title}</h2>
              {badge ? <div className="shrink-0 pt-1">{badge}</div> : null}
            </div>
            {metadata ? (
              <div className={`mt-1.5 flex flex-col items-start gap-1.5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1 ${showIllustration ? metadataReserve[illustrationVariant] : ""}`}>
                {metadata}
              </div>
            ) : null}
            {extra}
          </div>
        </div>
        {showIllustration ? (
          <img
            src={illustrationSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            className={`entity-header-illustration pointer-events-none absolute bottom-0 h-auto object-contain object-right-bottom select-none ${hasActions ? "right-0 w-[clamp(6.5rem,28cqw,7.5rem)] md:right-[10rem] md:w-[clamp(7rem,15cqw,9rem)]" : `right-0 ${illustrationSize[illustrationVariant]}`}`}
          />
        ) : null}
      </div>
      {hasActions ? (
        <div className="relative z-20 mt-3 flex max-w-full flex-wrap items-center justify-end gap-1.5 md:absolute md:top-3 md:right-3 md:mt-0">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
