import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  CircleCheck,
  CircleMinus,
  Info,
  Loader2,
  TriangleAlert,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type AnnouncementVariant = "success" | "error" | "warning" | "info";

export type AnnouncementAction = {
  label: string;
  loadingLabel?: string;
  icon?: ReactNode;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  tone?: "positive" | "neutral";
};

const VARIANT_STYLES: Record<
  AnnouncementVariant,
  {
    banner: string;
    iconWrap: string;
    title: string;
    description: string;
    divider: string;
  }
> = {
  success: {
    banner: "border-[#A7F3D0] bg-[#ECFDF5]",
    iconWrap: "bg-[#D1FAE5] text-[#059669]",
    title: "text-[#065F46]",
    description: "text-[#047857]",
    divider: "bg-[#A7F3D0]",
  },
  error: {
    banner: "border-[#FECACA] bg-[#FEF2F2]",
    iconWrap: "bg-[#FEE2E2] text-[#DC2626]",
    title: "text-[#991B1B]",
    description: "text-[#991B1B]",
    divider: "bg-[#FECACA]",
  },
  warning: {
    banner: "border-[#FDE68A] bg-[#FFFBEB]",
    iconWrap: "bg-[#FEF3C7] text-[#D97706]",
    title: "text-[#92400E]",
    description: "text-[#92400E]",
    divider: "bg-[#FDE68A]",
  },
  info: {
    banner: "border-[#BFDBFE] bg-[#EFF6FF]",
    iconWrap: "bg-[#DBEAFE] text-[#2563EB]",
    title: "text-[#1E40AF]",
    description: "text-[#1E40AF]",
    divider: "bg-[#BFDBFE]",
  },
};

const DEFAULT_ICONS: Record<AnnouncementVariant, ReactNode> = {
  success: <CircleCheck aria-hidden="true" className="size-5" />,
  error: <CircleMinus aria-hidden="true" className="size-5" />,
  warning: <TriangleAlert aria-hidden="true" className="size-5" />,
  info: <Info aria-hidden="true" className="size-5" />,
};

const PAGE_STYLES: Record<
  AnnouncementVariant,
  {
    banner: string;
    iconWrap: string;
    title: string;
    description: string;
  }
> = {
  success: {
    banner: "border-success-soft-border bg-success-soft",
    iconWrap: "bg-success text-white",
    title: "text-foreground",
    description: "text-muted-foreground",
  },
  error: {
    banner: "border-destructive-soft-border bg-destructive-soft",
    iconWrap: "bg-destructive text-white",
    title: "text-foreground",
    description: "text-muted-foreground",
  },
  warning: {
    banner: "border-warning-soft-border bg-warning-soft",
    iconWrap: "bg-warning text-white",
    title: "text-foreground",
    description: "text-muted-foreground",
  },
  info: {
    banner: "border-info-soft-border bg-info-soft",
    iconWrap: "bg-info text-white",
    title: "text-foreground",
    description: "text-muted-foreground",
  },
};

const PAGE_ICONS: Record<AnnouncementVariant, ReactNode> = {
  success: <Check aria-hidden="true" className="size-4" />,
  error: <CircleMinus aria-hidden="true" className="size-4" />,
  warning: <TriangleAlert aria-hidden="true" className="size-4" />,
  info: <Info aria-hidden="true" className="size-4" />,
};

export function AnnouncementBanner({
  variant,
  title,
  description,
  icon,
  action,
  className,
  appearance = "contextual",
  dismissible = false,
  autoDismissMs,
  onDismiss,
}: {
  variant: AnnouncementVariant;
  title: string;
  description: string;
  icon?: ReactNode;
  action?: AnnouncementAction;
  className?: string;
  appearance?: "contextual" | "page";
  dismissible?: boolean;
  autoDismissMs?: number;
  onDismiss?: () => void;
}) {
  const pageStyles = PAGE_STYLES[variant];
  const styles = VARIANT_STYLES[variant];
  const loading = action?.loading === true;
  const disabled = action?.disabled === true || loading;
  const actionLabel = loading ? (action?.loadingLabel ?? action?.label ?? "") : (action?.label ?? "");
  const positive = action?.tone !== "neutral";
  const [paused, setPaused] = useState(false);
  const remaining = useRef(autoDismissMs ?? 0);
  const started = useRef(0);

  useEffect(() => {
    remaining.current = autoDismissMs ?? 0;
  }, [autoDismissMs, title, description, variant]);

  useEffect(() => {
    if (appearance !== "page" || autoDismissMs === undefined || onDismiss === undefined || paused) {
      return;
    }
    started.current = Date.now();
    const timer = window.setTimeout(() => onDismiss(), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - started.current));
    };
  }, [appearance, autoDismissMs, onDismiss, paused, title, description, variant]);

  if (appearance === "page") {
    return (
      <div
        className={cn(
          "flex w-full items-start gap-3 rounded-[12px] border px-3 py-3 motion-safe:transition-opacity motion-safe:duration-200 sm:px-4",
          pageStyles.banner,
          className,
        )}
        role={variant === "error" ? "alert" : "status"}
        aria-live={variant === "error" ? "assertive" : "polite"}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
        }}
      >
        <span className={cn("mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full", pageStyles.iconWrap)}>
          {icon ?? PAGE_ICONS[variant]}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-semibold", pageStyles.title)}>{title}</p>
          <p className={cn("mt-0.5 text-sm", pageStyles.description)}>{description}</p>
        </div>
        {action !== undefined ? (
          <button
            type="button"
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-secondary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            disabled={disabled}
            onClick={action.onClick}
          >
            {actionLabel}
          </button>
        ) : null}
        {dismissible ? (
          <button
            type="button"
            aria-label="Dismiss notification"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            onClick={onDismiss}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("@container w-full", className)}>
      <div
        role="status"
        className={cn(
          "flex flex-col gap-3 rounded-[12px] border p-3 @min-[560px]:flex-row @min-[560px]:items-center @min-[560px]:gap-4 @min-[560px]:p-4",
          styles.banner,
        )}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3 @min-[560px]:items-center">
          <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] @min-[560px]:size-10", styles.iconWrap)}>
            {icon ?? DEFAULT_ICONS[variant]}
          </span>
          <span aria-hidden="true" className={cn("hidden h-10 w-px shrink-0 @min-[560px]:block", styles.divider)} />
          <div className="min-w-0">
            <p className={cn("text-[15px] leading-5 font-semibold @min-[560px]:text-[16px]", styles.title)}>{title}</p>
            <p className={cn("mt-0.5 text-[13px] leading-[1.5] font-normal @min-[560px]:text-[14px]", styles.description)}>{description}</p>
          </div>
        </div>
        {action !== undefined ? (
          <button
            type="button"
            className={cn(
              "inline-flex h-11 min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed @min-[560px]:w-auto",
              positive
                ? "border border-[#059669] bg-white text-[#047857] hover:bg-[#ECFDF5] active:bg-[#D1FAE5] focus-visible:ring-[#059669] disabled:border-[#A7F3D0] disabled:bg-white disabled:text-[#94A3B8]"
                : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] focus-visible:ring-[#059669] disabled:border-[#E2E8F0] disabled:text-[#94A3B8]",
            )}
            disabled={disabled}
            aria-busy={loading}
            onClick={action.onClick}
          >
            {loading ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : action.icon}
            <span>{actionLabel}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
