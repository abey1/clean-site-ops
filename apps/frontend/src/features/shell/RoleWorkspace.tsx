import { useEffect, useRef, useState, type ReactNode } from "react";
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
  email = "",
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
  email?: string;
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
  const [profileOpen, setProfileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const compactCleaner = useCompact(role === "Cleaner");
  const narrowNav = useNarrowNav();
  const items = itemsFor(role);

  function choose(next: WorkspaceSection) {
    onSection(next);
    setMenuOpen(false);
    setProfileOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      menuButtonRef.current?.focus();
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!profileOpen) return;
    function onPointer(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (profileMenuRef.current?.contains(target) || profileButtonRef.current?.contains(target)) return;
      setProfileOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [profileOpen]);

  if (compactCleaner) {
    return (
      <CleanerPhone
        personName={personName}
        email={email}
        role={role}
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
        className={`${menuOpen ? "translate-x-0" : "-translate-x-full"} fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#0b2348] text-white transition-transform lg:static lg:w-16 lg:translate-x-0 xl:w-64`}
        aria-hidden={narrowNav && !menuOpen ? true : undefined}
        inert={narrowNav && !menuOpen ? true : undefined}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-5 xl:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#1d4ed8]">
              <Droplets aria-hidden="true" className="size-5" />
            </span>
            <span className="truncate text-lg font-semibold tracking-tight lg:hidden xl:inline">{BRAND}</span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg text-white lg:hidden"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          >
            <X aria-hidden="true" />
          </button>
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
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-3 lg:h-16 lg:px-5 xl:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button
              ref={menuButtonRef}
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-lg text-[#0F172A] lg:hidden"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu aria-hidden="true" />
            </button>
            <span className="truncate text-sm font-semibold text-[#0F172A] lg:hidden">{BRAND}</span>
            <span className="hidden truncate text-sm font-semibold text-[#0F172A] lg:inline xl:hidden">{BRAND}</span>
          </div>
          <div className="ml-auto flex items-center gap-1 lg:gap-2">
            <button
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
              aria-expanded={noticesOpen}
              onClick={onToggleNotices}
            >
              <Bell aria-hidden="true" className="size-5" />
            </button>
            <span className="hidden max-w-[12rem] text-right lg:block">
              <span className="block truncate text-sm font-semibold text-slate-900">{personName || role}</span>
              <span className="block truncate text-xs text-slate-500">{email || role}</span>
            </span>
            <div className="relative lg:hidden">
              <button
                ref={profileButtonRef}
                type="button"
                className="flex size-11 items-center justify-center rounded-full bg-[#C7D2FE] text-sm font-semibold text-[#3730A3]"
                aria-label="Open profile menu"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={() => setProfileOpen((open) => !open)}
              >
                {initials(personName, role)}
              </button>
              {profileOpen ? (
                <div
                  ref={profileMenuRef}
                  role="menu"
                  className="absolute right-0 z-30 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-md"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-full bg-[#C7D2FE] text-sm font-semibold text-[#3730A3]">
                      {initials(personName, role)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[#0F172A]">{personName || role}</span>
                      {email ? <span className="block truncate text-xs text-[#64748B]">{email}</span> : null}
                      <span className="block text-xs text-[#64748B]">{role}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="mt-3 flex w-full items-center rounded-lg px-3 py-2 text-left text-sm text-[#0F172A] hover:bg-[#F1F5F9]"
                    onClick={() => choose("account")}
                  >
                    Account settings
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-[#0F172A] hover:bg-[#F1F5F9]"
                    disabled={loggingOut}
                    onClick={onLogOut}
                  >
                    {loggingOut ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <LogOut aria-hidden="true" className="size-4" />}
                    {loggingOut ? "Logging out…" : "Log out"}
                  </button>
                </div>
              ) : null}
            </div>
            <span className="hidden size-10 items-center justify-center rounded-full bg-[#C7D2FE] text-sm font-semibold text-[#3730A3] lg:flex">
              {initials(personName, role)}
            </span>
            <button
              type="button"
              className="hidden items-center gap-1 rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-100 lg:inline-flex"
              disabled={loggingOut}
              onClick={onLogOut}
            >
              {loggingOut ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <LogOut aria-hidden="true" className="size-4" />}
              <span>{loggingOut ? "Logging out…" : "Log out"}</span>
            </button>
          </div>
        </header>
        {noticesOpen ? <div className="border-b border-slate-200 bg-white px-4 py-4 lg:px-5 xl:px-8">{notices}</div> : null}
        {logoutError ? (
          <div className="px-4 pt-4 lg:px-5 xl:px-8">
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{logoutError}</AlertDescription>
            </Alert>
          </div>
        ) : null}
        <main className="flex-1 px-4 py-5 lg:px-5 xl:px-8">{children}</main>
      </div>
    </div>
  );
}

function CleanerPhone({
  personName,
  email,
  role,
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
  email: string;
  role: MembershipChoice["role"];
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
  const [profileOpen, setProfileOpen] = useState(false);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileOpen) return;
    function onPointer(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (profileMenuRef.current?.contains(target) || profileButtonRef.current?.contains(target)) return;
      setProfileOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [profileOpen]);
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
          <span className="relative">
            <button
              ref={profileButtonRef}
              type="button"
              className="flex size-11 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold"
              aria-label="Open profile menu"
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              onClick={() => setProfileOpen((open) => !open)}
            >
              {initials(personName, "Cleaner")}
            </button>
            {profileOpen ? (
              <div
                ref={profileMenuRef}
                role="menu"
                className="absolute right-0 z-30 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700 bg-[#10243f] p-3 text-white shadow-md"
              >
                <p className="truncate text-sm font-semibold">{personName || role}</p>
                {email ? <p className="truncate text-xs text-slate-300">{email}</p> : null}
                <p className="text-xs text-slate-300">{role}</p>
                <button
                  type="button"
                  role="menuitem"
                  className="mt-3 flex w-full items-center rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10"
                  onClick={() => {
                    setProfileOpen(false);
                    onSection("account");
                  }}
                >
                  Account settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10"
                  disabled={loggingOut}
                  onClick={onLogOut}
                >
                  {loggingOut ? "Logging out…" : "Log out"}
                </button>
              </div>
            ) : null}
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
      aria-label={item.label}
      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm lg:justify-center xl:justify-start ${current ? "bg-[#16386b] font-medium text-white" : "text-slate-200 hover:bg-white/10"}`}
      onClick={() => onChoose(item.id)}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="lg:hidden xl:inline">{item.label}</span>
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
    const query = window.matchMedia("(min-width: 768px)");
    const apply = () => setCompact(!query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [enabled]);
  return enabled && compact;
}

function useNarrowNav(): boolean {
  const [narrow, setNarrow] = useState(() => !window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const apply = () => setNarrow(!query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return narrow;
}
