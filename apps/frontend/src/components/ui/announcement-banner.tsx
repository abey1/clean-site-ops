import { type ReactNode } from "react";
import {
  CircleCheck,
  CircleMinus,
  Info,
  Loader2,
  TriangleAlert,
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

export function AnnouncementBanner({
  variant,
  title,
  description,
  icon,
  action,
  className,
}: {
  variant: AnnouncementVariant;
  title: string;
  description: string;
  icon?: ReactNode;
  action?: AnnouncementAction;
  className?: string;
}) {
  const styles = VARIANT_STYLES[variant];
  const loading = action?.loading === true;
  const disabled = action?.disabled === true || loading;
  const actionLabel = loading ? (action?.loadingLabel ?? action?.label ?? "") : (action?.label ?? "");
  const positive = action?.tone !== "neutral";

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
