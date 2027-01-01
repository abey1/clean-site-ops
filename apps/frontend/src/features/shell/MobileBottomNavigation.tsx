import { useEffect, useId, useRef, type ReactNode } from "react";
import { LogOut, X } from "lucide-react";

import type { WorkspaceSection } from "./RoleWorkspace";
import {
  ACCOUNT_NAV_ITEM,
  mobileMoreItems,
  mobilePrimaryItems,
  moreItemIsActive,
  type NavigationRole,
} from "./workspace-navigation";

export function MobileBottomNavigation({
  role,
  section,
  scanAvailable,
  moreOpen,
  scanOpen,
  onSection,
  onMoreOpen,
  onScanOpen,
}: {
  role: NavigationRole;
  section: WorkspaceSection;
  scanAvailable: boolean;
  moreOpen: boolean;
  scanOpen: boolean;
  onSection: (section: WorkspaceSection) => void;
  onMoreOpen: (open: boolean) => void;
  onScanOpen: (open: boolean) => void;
}) {
  const items = mobilePrimaryItems(role, scanAvailable);
  const moreActive = moreOpen || moreItemIsActive(role, section, scanAvailable);

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border-t border-white/10 bg-[#0b2348] pb-[env(safe-area-inset-bottom)] text-white shadow-[0_-8px_24px_rgb(11_35_72_/_0.18)] md:hidden"
    >
      <div className="grid h-[68px] grid-cols-5 px-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const current =
            item.kind === "more"
              ? moreActive
              : item.kind === "scan"
                ? scanOpen || section === "scan"
                : !moreOpen && !scanOpen && section === item.id;
          const prominent = item.kind === "scan";
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-current={current ? "page" : undefined}
              aria-expanded={item.kind === "more" ? moreOpen : item.kind === "scan" ? scanOpen : undefined}
              aria-haspopup={item.kind === "more" || item.kind === "scan" ? "dialog" : undefined}
              className="flex min-h-11 min-w-11 items-center justify-center px-0.5 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
              onClick={() => {
                if (item.kind === "more") {
                  onScanOpen(false);
                  onMoreOpen(!moreOpen);
                  return;
                }
                if (item.kind === "scan") {
                  onMoreOpen(false);
                  if (role === "Cleaner") {
                    onScanOpen(false);
                    onSection("scan");
                    return;
                  }
                  onScanOpen(!scanOpen);
                  return;
                }
                onMoreOpen(false);
                onScanOpen(false);
                onSection(item.id);
              }}
            >
              {prominent ? (
                <span
                  className={`flex size-[52px] flex-col items-center justify-center rounded-full text-white ${
                    current ? "bg-[#047857] ring-2 ring-[#34D399]" : "bg-[#009E60]"
                  }`}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  <span className="mt-0.5 text-[10px] font-semibold leading-none">{item.label}</span>
                </span>
              ) : (
                <span
                  className={`flex min-h-11 w-full max-w-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] font-medium ${
                    current ? "bg-[#0f7a4a] text-[#7DFFC0]" : "text-slate-300"
                  }`}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  <span>{item.label}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function MobileMoreSheet({
  role,
  section,
  scanAvailable,
  open,
  onClose,
  onSection,
  onLogOut,
  loggingOut,
  tone = "light",
}: {
  role: NavigationRole;
  section: WorkspaceSection;
  scanAvailable: boolean;
  open: boolean;
  onClose: () => void;
  onSection: (section: WorkspaceSection) => void;
  onLogOut: () => void;
  loggingOut: boolean;
  tone?: "light" | "dark";
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const items = mobileMoreItems(role, scanAvailable);
  const dark = tone === "dark";

  useSheetFocus(open, closeRef, onClose);

  if (!open) return null;

  return (
    <BottomSheet title="More" titleId={titleId} closeRef={closeRef} onClose={onClose} tone={tone}>
      <div className="flex flex-col gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const current = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={current ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${
                current
                  ? dark
                    ? "bg-white/10 font-medium text-[#34D399]"
                    : "bg-[#ECFDF5] font-medium text-[#047857]"
                  : dark
                    ? "text-slate-100 hover:bg-white/10"
                    : "text-[#0F172A] hover:bg-slate-50"
              }`}
              onClick={() => {
                onSection(item.id);
                onClose();
              }}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              {item.label}
            </button>
          );
        })}
        <button
          type="button"
          aria-current={section === "account" ? "page" : undefined}
          className={`mt-2 flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${
            section === "account"
              ? dark
                ? "bg-white/10 font-medium text-[#34D399]"
                : "bg-[#ECFDF5] font-medium text-[#047857]"
              : dark
                ? "text-slate-100 hover:bg-white/10"
                : "text-[#0F172A] hover:bg-slate-50"
          }`}
          onClick={() => {
            onSection("account");
            onClose();
          }}
        >
          <ACCOUNT_NAV_ITEM.icon aria-hidden="true" className="size-5 shrink-0" />
          {role === "Receptionist" ? "Settings" : ACCOUNT_NAV_ITEM.label}
        </button>
        <button
          type="button"
          className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${
            dark ? "text-slate-100 hover:bg-white/10" : "text-[#0F172A] hover:bg-slate-50"
          }`}
          disabled={loggingOut}
          onClick={onLogOut}
        >
          <LogOut aria-hidden="true" className="size-5 shrink-0" />
          {loggingOut ? "Logging out…" : "Log out"}
        </button>
      </div>
    </BottomSheet>
  );
}

export function MobileScanSheet({
  open,
  onClose,
  children,
  tone = "light",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  tone?: "light" | "dark";
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useSheetFocus(open, closeRef, onClose);
  if (!open) return null;
  return (
    <BottomSheet title="Check in" titleId={titleId} closeRef={closeRef} onClose={onClose} tone={tone}>
      <p className={`mb-3 text-sm ${tone === "dark" ? "text-slate-300" : "text-[#64748B]"}`}>
        Enter the site code to check in or check out. Camera scanning is not available yet.
      </p>
      {children}
    </BottomSheet>
  );
}

function BottomSheet({
  title,
  titleId,
  closeRef,
  onClose,
  children,
  tone = "light",
}: {
  title: string;
  titleId: string;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <button type="button" className="absolute inset-0 bg-slate-900/40" aria-label={`Close ${title}`} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-2xl px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg ${
          dark ? "bg-[#10243f] text-white" : "bg-white text-[#0F172A]"
        }`}
      >
        <div className={`mx-auto mb-3 h-1 w-10 rounded-full ${dark ? "bg-slate-500" : "bg-slate-300"}`} aria-hidden="true" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={`inline-flex size-11 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${
              dark ? "text-white hover:bg-white/10" : "text-[#0F172A] hover:bg-slate-100"
            }`}
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function useSheetFocus(
  open: boolean,
  closeRef: React.RefObject<HTMLButtonElement | null>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = closeRef.current?.closest("[role='dialog']");
      if (!(dialog instanceof HTMLElement)) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter(
        (element) => !element.hasAttribute("disabled"),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
      previousFocus?.focus();
    };
  }, [open, closeRef]);
}
