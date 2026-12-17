import { useEffect, useState, type ReactNode } from "react";
import {
  AlertCircle,
  Bell,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Droplets,
  FileWarning,
  History,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Package,
  Settings,
  Shield,
  Users,
  Wrench,
  X,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { MembershipChoice } from "../sign-in/types";

export type WorkspaceSection =
  | "home"
  | "sites"
  | "employees"
  | "attendance"
  | "reports"
  | "supplies"
  | "equipment"
  | "inspections"
  | "messages"
  | "audit"
  | "billing"
  | "business"
  | "account";

const BRAND = "CleanProf";

type Item = {
  id: WorkspaceSection;
  label: string;
  icon: typeof Home;
};

const OWNER_ITEMS: Item[] = [
  { id: "home", label: "Dashboard", icon: LayoutDashboard },
  { id: "sites", label: "Sites", icon: MapPin },
  { id: "employees", label: "Employees", icon: Users },
  { id: "attendance", label: "Attendance", icon: ClipboardCheck },
  { id: "reports", label: "Cleaning reports", icon: FileWarning },
  { id: "supplies", label: "Supplies", icon: Package },
  { id: "equipment", label: "Equipment", icon: Wrench },
  { id: "inspections", label: "Inspections", icon: ClipboardList },
  { id: "messages", label: "Messages", icon: MessageSquare },
  { id: "audit", label: "Audit history", icon: History },
  { id: "billing", label: "Billing", icon: Shield },
  { id: "business", label: "Business settings", icon: Building2 },
];

const SUPERVISOR_ITEMS: Item[] = [
  { id: "home", label: "Dashboard", icon: LayoutDashboard },
  { id: "sites", label: "My sites", icon: MapPin },
  { id: "employees", label: "Cleaners", icon: Users },
  { id: "attendance", label: "Attendance", icon: ClipboardCheck },
  { id: "reports", label: "Cleaning reports", icon: FileWarning },
  { id: "supplies", label: "Supply requests", icon: Package },
  { id: "equipment", label: "Equipment", icon: Wrench },
  { id: "inspections", label: "Inspections", icon: ClipboardList },
  { id: "messages", label: "Messages", icon: MessageSquare },
];

const RECEPTIONIST_ITEMS: Item[] = [
  { id: "home", label: "Dashboard", icon: LayoutDashboard },
  { id: "sites", label: "Sites", icon: MapPin },
  { id: "reports", label: "Cleaning reports", icon: FileWarning },
  { id: "supplies", label: "Supply requests", icon: Package },
  { id: "equipment", label: "Equipment faults", icon: Wrench },
  { id: "messages", label: "Messages", icon: MessageSquare },
];

const CLEANER_ITEMS: Item[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "sites", label: "My sites", icon: MapPin },
  { id: "attendance", label: "My attendance", icon: ClipboardCheck },
  { id: "supplies", label: "Request supplies", icon: Package },
  { id: "equipment", label: "Report a fault", icon: Wrench },
  { id: "inspections", label: "Inspections", icon: ClipboardList },
  { id: "messages", label: "Messages", icon: MessageSquare },
];

const ACCOUNT_ITEM: Item = { id: "account", label: "Account settings", icon: Settings };

export function RoleWorkspace({
  role,
  personName,
  section,
  onSection,
  onLogOut,
  loggingOut,
  logoutError,
  notices,
  noticesOpen,
  onToggleNotices,
  cleanerHome,
  children,
}: {
  role: MembershipChoice["role"];
  personName: string;
  section: WorkspaceSection;
  onSection: (section: WorkspaceSection) => void;
  onLogOut: () => void;
  loggingOut: boolean;
  logoutError: string | null;
  notices: ReactNode;
  noticesOpen: boolean;
  onToggleNotices: () => void;
  cleanerHome: ReactNode;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const compactCleaner = useCompact(role === "Cleaner");
  const items = itemsFor(role);

  function choose(next: WorkspaceSection) {
    onSection(next);
    setMenuOpen(false);
  }

  if (compactCleaner) {
    return (
      <CleanerPhone
        personName={personName}
        section={section}
        onSection={choose}
        onLogOut={onLogOut}
        loggingOut={loggingOut}
        logoutError={logoutError}
        notices={notices}
        noticesOpen={noticesOpen}
        onToggleNotices={onToggleNotices}
        cleanerHome={cleanerHome}
      >
        {children}
      </CleanerPhone>
    );
  }

  return (
    <div className="scheme-light flex min-h-dvh bg-[#f3f6fb] font-sans text-slate-900">
      {menuOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}
      <aside
        className={`${menuOpen ? "translate-x-0" : "-translate-x-full"} fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#0b2348] text-white transition-transform lg:static lg:translate-x-0`}
      >
        <div className="flex items-center gap-2 px-5 py-5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[#1d4ed8]">
            <Droplets aria-hidden="true" className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">{BRAND}</span>
        </div>
        <nav aria-label="Workspace" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3">
          {items.map((item) => (
            <NavButton key={item.id} item={item} current={section === item.id} onChoose={choose} />
          ))}
        </nav>
        <div className="px-3 py-4">
          <NavButton item={ACCOUNT_ITEM} current={section === "account"} onChoose={choose} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-8">
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-lg text-slate-700 lg:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
          <span className="text-sm font-medium text-slate-500 lg:hidden">{BRAND}</span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
              aria-expanded={noticesOpen}
              onClick={onToggleNotices}
            >
              <Bell aria-hidden="true" className="size-5" />
            </button>
            <span className="hidden text-right sm:block">
              <span className="block text-sm font-semibold text-slate-900">{personName || role}</span>
              <span className="block text-xs text-slate-500">{role}</span>
            </span>
            <span className="flex size-10 items-center justify-center rounded-full bg-[#dbeafe] text-sm font-semibold text-[#1d4ed8]">
              {initials(personName, role)}
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-100"
              disabled={loggingOut}
              onClick={onLogOut}
            >
              {loggingOut ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <LogOut aria-hidden="true" className="size-4" />}
              <span className="hidden sm:inline">{loggingOut ? "Logging out…" : "Log out"}</span>
            </button>
          </div>
        </header>
        {noticesOpen ? <div className="border-b border-slate-200 bg-white px-4 py-4 lg:px-8">{notices}</div> : null}
        {logoutError ? (
          <div className="px-4 pt-4 lg:px-8">
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{logoutError}</AlertDescription>
            </Alert>
          </div>
        ) : null}
        <main className="flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function CleanerPhone({
  personName,
  section,
  onSection,
  onLogOut,
  loggingOut,
  notices,
  noticesOpen,
  onToggleNotices,
  logoutError,
  cleanerHome,
  children,
}: {
  personName: string;
  section: WorkspaceSection;
  onSection: (section: WorkspaceSection) => void;
  onLogOut: () => void;
  loggingOut: boolean;
  notices: ReactNode;
  noticesOpen: boolean;
  onToggleNotices: () => void;
  logoutError: string | null;
  cleanerHome: ReactNode;
  children: ReactNode;
}) {
  const tabs: Item[] = [
    { id: "home", label: "Home", icon: Home },
    { id: "sites", label: "My sites", icon: MapPin },
    { id: "attendance", label: "History", icon: History },
    { id: "account", label: "Profile", icon: Settings },
  ];
  return (
    <div className="scheme-dark flex min-h-dvh flex-col bg-[#070b10] font-sans text-slate-100">
      <header className="flex items-center justify-between bg-[#10243f] px-4 py-3 text-white">
        <span className="flex items-center gap-2 font-semibold">
          <Droplets aria-hidden="true" className="size-5 text-sky-300" />
          {BRAND}
        </span>
        <span className="flex items-center gap-2">
          <button type="button" aria-label="Notifications" aria-expanded={noticesOpen} onClick={onToggleNotices}>
            <Bell aria-hidden="true" className="size-5" />
          </button>
          <span className="flex size-8 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold">
            {initials(personName, "Cleaner")}
          </span>
        </span>
      </header>
      {noticesOpen ? <div className="border-b border-slate-800 px-4 py-3">{notices}</div> : null}
      {logoutError ? (
        <p className="px-4 pt-3 text-sm text-red-300" role="alert">{logoutError}</p>
      ) : null}
      <main className="flex-1 px-4 py-5 pb-24">{section === "home" ? cleanerHome : children}</main>
      <nav aria-label="Cleaner" className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-slate-800 bg-[#0b1016] px-2 py-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          const current = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={current ? "page" : undefined}
              className={`flex flex-col items-center gap-1 rounded-lg py-1 text-xs ${current ? "text-teal-300" : "text-slate-400"}`}
              onClick={() => onSection(item.id)}
            >
              <Icon aria-hidden="true" className="size-5" />
              {item.label}
            </button>
          );
        })}
      </nav>
      <button type="button" className="sr-only" disabled={loggingOut} onClick={onLogOut}>
        Log out
      </button>
    </div>
  );
}

function NavButton({
  item,
  current,
  onChoose,
}: {
  item: Item;
  current: boolean;
  onChoose: (section: WorkspaceSection) => void;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      aria-current={current ? "page" : undefined}
      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${current ? "bg-[#16386b] font-medium text-white" : "text-slate-200 hover:bg-white/10"}`}
      onClick={() => onChoose(item.id)}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {item.label}
    </button>
  );
}

function itemsFor(role: MembershipChoice["role"]): Item[] {
  if (role === "Owner") return OWNER_ITEMS;
  if (role === "Supervisor") return SUPERVISOR_ITEMS;
  if (role === "Receptionist") return RECEPTIONIST_ITEMS;
  return CLEANER_ITEMS;
}

function initials(name: string, role: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return role.slice(0, 2).toUpperCase();
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function useCompact(enabled: boolean): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setCompact(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [enabled]);
  return enabled && compact;
}
