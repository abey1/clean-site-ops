import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  Clock,
  Ellipsis,
  FileText,
  Filter,
  House,
  Mail,
  MapPin,
  Plus,
  QrCode,
  Search,
  Tag,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";
import { type CleanerChoice } from "./AssignCleaner";
import { AssignSupervisor, type SupervisorChoice } from "./AssignSupervisor";
import { CreateSite } from "./CreateSite";
import { DeactivateSite } from "./DeactivateSite";
import { InactiveSiteBanner } from "./ReactivateSite";
import { SiteCleanersTab } from "./SiteCleanersTab";
import { RegisterSiteQr } from "./RegisterSiteQr";
import { ReplaceSiteQr } from "./ReplaceSiteQr";
import { AssignmentList, type ShiftAssignment, type ShiftDay, type SiteShift } from "./ShiftAssignmentCard";
import { ShiftCardList } from "./ShiftCardList";
import { DAY_SHORT } from "./shift-display";
import { UpdateSite, type SiteDetails } from "./UpdateSite";

type StaffRole = "Owner" | "Supervisor" | "Receptionist" | "Cleaner";
type SiteStatus = "DRAFT" | "ACTIVE" | "INACTIVE";

type Site = SiteDetails & {
  id: string;
  status: SiteStatus;
  supervisorName: string | null;
};

type PendingReplacement = {
  id: string;
  siteId: string;
  labelNumber: number;
  token: string | null;
};

type ActiveSiteQr = {
  siteId: string;
  token: string | null;
};

type ListError = "session" | "closed" | "unavailable";

const LIST_ERRORS: Record<ListError, string> = {
  session: "This session cannot show sites. Sign in again.",
  closed: "This business cannot show sites right now.",
  unavailable: "Sites could not be loaded. Try again.",
};

const STATUS_LABELS: Record<SiteStatus, string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

type BoardTab = "overview" | "shifts" | "assignments" | "qr" | "cleaners";
type StatusFilter = "ALL" | SiteStatus;

const TABS: Array<{ id: BoardTab; label: string; shortLabel: string; icon: typeof House }> = [
  { id: "overview", label: "Overview", shortLabel: "Overview", icon: House },
  { id: "shifts", label: "Shifts", shortLabel: "Shifts", icon: Calendar },
  { id: "assignments", label: "Assignments", shortLabel: "Assign", icon: Users },
  { id: "qr", label: "QR code", shortLabel: "QR", icon: QrCode },
  { id: "cleaners", label: "Cleaners", shortLabel: "Cleaners", icon: UserRound },
];

const TAB_IDS = TABS.map((item) => item.id);

export function SiteList({
  sessionId,
  membershipId,
  role,
  refreshKey = 0,
  disabled = false,
  onSiteCreated,
}: {
  sessionId: string;
  membershipId: string;
  role: StaffRole;
  refreshKey?: number;
  disabled?: boolean;
  onSiteCreated?: () => void;
}) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);
  const [supervisors, setSupervisors] = useState<SupervisorChoice[] | null>(null);
  const [supervisorListError, setSupervisorListError] = useState(false);
  const [cleaners, setCleaners] = useState<CleanerChoice[] | null>(null);
  const [cleanerListError, setCleanerListError] = useState(false);
  const [activeQrLabels, setActiveQrLabels] = useState<ActiveSiteQr[] | null>(null);
  const [qrListError, setQrListError] = useState(false);
  const [pendingReplacements, setPendingReplacements] = useState<PendingReplacement[] | null>(null);
  const [replacementListError, setReplacementListError] = useState(false);
  const [shifts, setShifts] = useState<SiteShift[] | null>(null);
  const [shiftListError, setShiftListError] = useState(false);
  const [shiftKey, setShiftKey] = useState(0);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const initialNav = readSiteNavigation();
  const [selectedId, setSelectedId] = useState<string | null>(initialNav.siteId);
  const [tab, setTab] = useState<BoardTab>(initialNav.tab);
  const [detailsOpen, setDetailsOpen] = useState(initialNav.siteId !== null);
  const [addingSite, setAddingSite] = useState(false);
  const [createdNote, setCreatedNote] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [siteDetailsOpen, setSiteDetailsOpen] = useState(false);
  const [shiftSummaryOpen, setShiftSummaryOpen] = useState(false);
  const [editingSite, setEditingSite] = useState(false);
  const [editHost, setEditHost] = useState<HTMLDivElement | null>(null);
  const compactBoard = useCompactBoard();
  const listRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const pageScroll = useRef(0);
  const detailsFromList = useRef(false);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const wasDesktop = useRef(!compactBoard);
  const supervisorView = role === "Supervisor";

  useEffect(() => {
    function closeSiteMenu(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("[data-site-menu]") === null) {
        setMoreOpen(false);
      }
    }
    function closeSiteMenuOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMoreOpen(false);
    }
    document.addEventListener("mousedown", closeSiteMenu);
    document.addEventListener("keydown", closeSiteMenuOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeSiteMenu);
      document.removeEventListener("keydown", closeSiteMenuOnEscape);
    };
  }, []);

  useEffect(() => {
    function syncFromHistory() {
      const next = readSiteNavigation();
      setSelectedId(next.siteId);
      setTab(next.tab);
      setDetailsOpen(next.siteId !== null);
      setMoreOpen(false);
      detailsFromList.current = next.siteId !== null;
      window.requestAnimationFrame(() => {
        if (next.siteId === null) {
          if (listRef.current) listRef.current.scrollTop = listScroll.current;
          window.scrollTo(0, pageScroll.current);
        }
      });
    }
    window.addEventListener("popstate", syncFromHistory);
    return () => window.removeEventListener("popstate", syncFromHistory);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void requestSites(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setSites(null);
        return;
      }
      setError(null);
      setSites(result.sites);
    });
    if (role === "Owner" || role === "Supervisor" || role === "Receptionist") {
      void requestQrLabels(sessionId, membershipId).then((result) => {
        if (cancelled) return;
        if ("error" in result) {
          setQrListError(true);
          setActiveQrLabels(null);
          return;
        }
        setQrListError(false);
        setActiveQrLabels(result.labels);
      });
      void requestReplacements(sessionId, membershipId).then((result) => {
        if (cancelled) return;
        if ("error" in result) {
          setReplacementListError(true);
          setPendingReplacements(null);
          return;
        }
        setReplacementListError(false);
        setPendingReplacements(result.replacements);
      });
      void requestCleaners(sessionId, membershipId).then((result) => {
        if (cancelled) return;
        if ("error" in result) {
          setCleanerListError(true);
          setCleaners(null);
          return;
        }
        setCleanerListError(false);
        setCleaners(result.cleaners);
      });
      void requestShifts(sessionId, membershipId).then((result) => {
        if (cancelled) return;
        if ("error" in result) {
          setShiftListError(true);
          setShifts(null);
          return;
        }
        setShiftListError(false);
        setShifts(result.shifts);
      });
    } else {
      setCleaners(null);
      setCleanerListError(false);
      setActiveQrLabels(null);
      setQrListError(false);
      setPendingReplacements(null);
      setReplacementListError(false);
      setShifts(null);
      setShiftListError(false);
    }
    if (role !== "Owner" && role !== "Receptionist") {
      setSupervisors(null);
      setSupervisorListError(false);
      return () => {
        cancelled = true;
      };
    }
    void requestSupervisors(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setSupervisorListError(true);
        setSupervisors(null);
        return;
      }
      setSupervisorListError(false);
      setSupervisors(result.supervisors);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey, role, shiftKey]);

  const errorMessage = error === null ? null : LIST_ERRORS[error];
  const needle = query.trim().toLowerCase();
  const visibleSites = (sites ?? []).filter((site) => {
    if (statusFilter !== "ALL" && site.status !== statusFilter) return false;
    if (needle === "") return true;
    return `${site.siteName} ${site.siteCode} ${site.suburb} ${site.addressLine1}`.toLowerCase().includes(needle);
  });
  const selected = compactBoard
    ? (detailsOpen ? sites?.find((site) => site.id === selectedId) ?? null : null)
    : (sites?.find((site) => site.id === selectedId) ?? visibleSites[0] ?? null);
  const selectedShifts = selected === null ? [] : (shifts ?? []).filter((shift) => shift.siteId === selected.id);
  const openShifts = selectedShifts.filter((shift) => shift.status !== "CANCELLED");
  const activeAssignments = selectedShifts.flatMap((shift) =>
    shift.assignments.filter((assignment) => assignment.assignmentStatus !== "ENDED"),
  );
  const cleanerNames = [...new Set(activeAssignments.map((assignment) => assignment.cleanerName))];
  const durations = [...new Set(openShifts.map((shift) => shift.expectedDurationMinutes))];
  const durationLabel = durations.length === 0 ? "—" : durations.length === 1 ? `${durations[0]} min` : "Mixed";
  const qrToken = selected === null ? null : activeQrLabels?.find((item) => item.siteId === selected.id)?.token ?? null;
  const qrRegistered = selected !== null && (activeQrLabels ?? []).some((item) => item.siteId === selected.id);
  const selectedAccent = supervisorView
    ? "border-emerald-300 bg-emerald-50"
    : "border-sky-300 bg-sky-50";
  const tabAccent = "bg-[#009E60] font-semibold text-white";

  function writeNavigation(siteId: string | null, nextTab: BoardTab, mode: "push" | "replace") {
    const url = new URL(window.location.href);
    if (siteId === null) {
      url.searchParams.delete("site");
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("site", siteId);
      if (nextTab === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", nextTab);
    }
    const state = { siteBoard: true, siteId, tab: nextTab };
    if (mode === "push") window.history.pushState(state, "", url);
    else window.history.replaceState(state, "", url);
  }

  function chooseSite(siteId: string, nextTab: BoardTab = "overview") {
    if (listRef.current) listScroll.current = listRef.current.scrollTop;
    pageScroll.current = window.scrollY;
    const openingFromList = compactBoard && !detailsOpen;
    setSelectedId(siteId);
    setTab(nextTab);
    setMoreOpen(false);
    setDetailsOpen(true);
    setSiteDetailsOpen(false);
    setShiftSummaryOpen(false);
    if (openingFromList) detailsFromList.current = true;
    writeNavigation(siteId, nextTab, openingFromList ? "push" : "replace");
    if (openingFromList) window.scrollTo(0, 0);
  }

  function chooseTab(nextTab: BoardTab) {
    setTab(nextTab);
    const siteId = selectedId ?? selected?.id ?? null;
    if (siteId !== null) writeNavigation(siteId, nextTab, "replace");
  }

  function closeDetails() {
    setDetailsOpen(false);
    setMoreOpen(false);
    if (detailsFromList.current) {
      detailsFromList.current = false;
      window.history.back();
    } else {
      writeNavigation(null, "overview", "replace");
    }
    window.requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listScroll.current;
      window.scrollTo(0, pageScroll.current);
    });
  }

  function inviteFromHeader() {
    const target = selectedId ?? visibleSites[0]?.id ?? sites?.[0]?.id ?? null;
    if (target === null) {
      chooseTab("cleaners");
      return;
    }
    chooseSite(target, "cleaners");
  }

  function reloadShifts() {
    setShiftKey((value) => value + 1);
  }

  useEffect(() => {
    if (!compactBoard) {
      wasDesktop.current = true;
      return;
    }
    if (wasDesktop.current) {
      const id = selectedId ?? sites?.[0]?.id ?? null;
      if (id !== null) {
        setSelectedId(id);
        setDetailsOpen(true);
        writeNavigation(id, tab, "replace");
      }
    }
    wasDesktop.current = false;
  }, [compactBoard, selectedId, sites, tab]);

  useEffect(() => {
    if (!compactBoard || !detailsOpen) return;
    const selectedTab = tabBarRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    selectedTab?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [compactBoard, detailsOpen, tab]);

  return (
    <section className={`flex flex-col ${compactBoard && detailsOpen ? "-mt-2 gap-3" : "gap-5"}`} aria-busy={sites === null && error === null}>
      {compactBoard && detailsOpen ? (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-[#009E60] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
          onClick={closeDetails}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {supervisorView ? "My sites" : "Sites"}
        </button>
      ) : (
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {supervisorView ? "My sites" : "Sites"}
          </h1>
          <p className="text-sm text-slate-500">
            {supervisorView
              ? "Sites assigned to you, with the shifts and cleaners you manage."
              : "Manage your cleaning sites, shifts and cleaner assignments."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={inviteFromHeader}>
            <UserPlus aria-hidden="true" />
            <span>Invite cleaner</span>
          </Button>
          {addingSite ? (
            <button
              type="button"
              disabled={disabled}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
              onClick={() => setAddingSite(false)}
            >
              <X aria-hidden="true" className="size-4" />
              <span>Close</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-4 text-sm font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
              onClick={() => setAddingSite(true)}
            >
              <Plus aria-hidden="true" className="size-4" />
              <span>Add site</span>
            </button>
          )}
        </div>
      </div>
      )}
      {createdNote !== null ? (
        <p role="status" className="text-sm text-slate-600">{createdNote}</p>
      ) : null}
      {addingSite && !(compactBoard && detailsOpen) ? (
        <CreateSite
          sessionId={sessionId}
          membershipId={membershipId}
          disabled={disabled}
          onCancel={() => setAddingSite(false)}
          onCreated={() => {
            setCreatedNote("The site was created.");
            setAddingSite(false);
            onSiteCreated?.();
          }}
        />
      ) : null}
      {sites === null && error === null ? (
        <p role="status" className="text-sm text-slate-500">Loading sites…</p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {(role === "Owner" || role === "Receptionist") && supervisorListError ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>Supervisors could not be loaded. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {qrListError ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>Site codes could not be loaded. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {replacementListError ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>Site code replacements could not be loaded. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {cleanerListError ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>Cleaners could not be loaded. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {shiftListError ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>Shifts could not be loaded. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {sites !== null && sites.length === 0 ? (
        <p role="status" className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-sm text-slate-500">
          {supervisorView ? "No sites are assigned to you." : "No sites are in this business. Add the first site to start shifts and QR codes."}
        </p>
      ) : null}
      {sites !== null && sites.length > 0 ? (
        <div className="grid items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div
            ref={listRef}
            className={`flex flex-col gap-3 ${compactBoard ? "" : "rounded-2xl border border-slate-200 bg-white p-3"} ${compactBoard && detailsOpen ? "hidden" : ""}`}
          >
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-1 basis-[12rem]">
                <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                <Input
                  aria-label="Search sites"
                  className="pl-9"
                  placeholder="Search sites..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <label className="relative">
                <Filter aria-hidden="true" className="pointer-events-none absolute top-3 left-2 size-4 text-slate-400" />
                <select
                  aria-label="Site status"
                  className="h-11 rounded-md border border-slate-200 bg-white py-0 pr-7 pl-7 text-sm text-slate-700"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                >
                  <option value="ALL">{compactBoard ? "All" : "All status"}</option>
                  <option value="ACTIVE">Active</option>
                  <option value="DRAFT">Draft</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </label>
            </div>
            {visibleSites.length === 0 ? (
              <p className="px-1 py-6 text-sm text-slate-500">No sites match that search.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {visibleSites.map((site) => {
                  const count = (shifts ?? []).filter((shift) => shift.siteId === site.id && shift.status !== "CANCELLED").length;
                  const people = new Set(
                    (shifts ?? [])
                      .filter((shift) => shift.siteId === site.id)
                      .flatMap((shift) => shift.assignments.filter((item) => item.assignmentStatus !== "ENDED").map((item) => item.cleanerName)),
                  ).size;
                  const current = (selected?.id ?? selectedId) === site.id;
                  return (
                    <li key={site.id}>
                      <button
                        type="button"
                        className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${current ? (compactBoard ? "border-[#86DDB4] bg-[#ECFDF5]" : selectedAccent) : "border-[#E2E8F0] bg-white hover:bg-slate-50"}`}
                        aria-current={current ? "true" : undefined}
                        onClick={() => chooseSite(site.id)}
                      >
                        <span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg ${compactBoard || supervisorView ? "bg-[#D1FAE5] text-[#009E60]" : "bg-sky-100 text-sky-700"}`}>
                          <Building2 aria-hidden="true" className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-slate-900">{site.siteName}</span>
                            <SiteStatusPill status={site.status} />
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">
                            {site.suburb} {site.state} {site.postcode}
                          </span>
                          <span className="mt-2 flex gap-3 text-xs text-slate-500">
                            <span>{count} {count === 1 ? "shift" : "shifts"}</span>
                            <span>{people > 0 ? `${people} ${people === 1 ? "cleaner" : "cleaners"}` : "No cleaner"}</span>
                          </span>
                        </span>
                        {compactBoard ? <ChevronRight aria-hidden="true" className="mt-2 size-4 shrink-0 text-slate-400" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {selected === null ? null : (
            <div className={`flex flex-col ${compactBoard ? "gap-3" : "gap-4"} ${compactBoard ? "" : "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"} ${compactBoard && !detailsOpen ? "hidden" : ""}`}>
              <div className={compactBoard ? `rounded-[12px] border p-3 ${selected.status === "ACTIVE" ? "border-[#A7F3D0] bg-[#ECFDF5]" : selected.status === "INACTIVE" ? "border-[#FECACA] bg-[#FEF2F2]" : "border-[#E2E8F0] bg-white"}` : ""}>
                <div className="flex items-start justify-between gap-2">
                  <div className={`min-w-0 flex-1 ${compactBoard ? "flex items-start gap-2.5" : ""}`}>
                    {compactBoard ? (
                      <span className={`flex size-11 shrink-0 items-center justify-center rounded-[10px] ${selected.status === "INACTIVE" ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#D1FAE5] text-[#009E60]"}`}>
                        <Building2 aria-hidden="true" className="size-6" />
                      </span>
                    ) : null}
                    <div className="min-w-0">
                      <div className={`flex min-w-0 ${compactBoard ? "flex-col items-start gap-1" : "flex-wrap items-center gap-2"}`}>
                        <h2 className={`min-w-0 break-words font-semibold text-[#0F172A] ${compactBoard ? "text-[18px] leading-6" : "text-xl text-slate-900"}`}>{selected.siteName}</h2>
                        <SiteStatusPill status={selected.status} compact={compactBoard} />
                      </div>
                      {compactBoard ? null : (
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                          <span className="inline-flex min-w-0 items-start gap-1 break-words">
                            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                            {selected.addressLine1}, {selected.suburb} {selected.state} {selected.postcode}
                          </span>
                          <span className="max-w-full truncate rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                            Code: {selected.siteCode}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <UpdateSite
                      key={selected.id}
                      sessionId={sessionId}
                      membershipId={membershipId}
                      site={selected}
                      compactTrigger={compactBoard}
                      buttonClassName={compactBoard ? "h-11 w-11 rounded-[10px] border-[#CBD5E1] bg-white px-0" : "h-11 min-w-11 rounded-lg border-[#CBD5E1] bg-white px-3"}
                      formHost={editHost}
                      onEditingChange={setEditingSite}
                      onSaved={(details) => {
                        setSites((current) =>
                          current === null
                            ? current
                            : current.map((item) => (item.id === selected.id ? { ...item, ...details } : item)),
                        );
                      }}
                    />
                    <div className="relative" data-site-menu="">
                      <button
                        type="button"
                        aria-label="More site actions"
                        aria-expanded={moreOpen}
                        aria-haspopup="menu"
                        className="inline-flex size-11 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
                        onClick={() => setMoreOpen((open) => !open)}
                      >
                        <Ellipsis aria-hidden="true" className="size-5" />
                      </button>
                      {moreOpen ? (
                        <div role="menu" className="absolute right-0 z-20 mt-1 min-w-[210px] max-w-[calc(100vw-1.5rem)] rounded-[12px] border border-[#E2E8F0] bg-white p-1.5 shadow-md">
                          {selected.status !== "INACTIVE" ? (
                            <DeactivateSite
                              sessionId={sessionId}
                              membershipId={membershipId}
                              siteId={selected.id}
                              siteName={selected.siteName}
                              appearance="menu"
                              onDeactivated={() => {
                                setSites((current) =>
                                  current === null
                                    ? current
                                    : current.map((item) => (item.id === selected.id ? { ...item, status: "INACTIVE" } : item)),
                                );
                                setMoreOpen(false);
                              }}
                            />
                          ) : (
                            <p className="px-3 py-2 text-sm text-slate-500">This site is inactive. Shifts and QR codes stay as they were.</p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
                {compactBoard ? (
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-5 text-[#475569]">
                    <span className="inline-flex min-w-0 max-w-full items-start gap-1 break-words">
                      <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                      {selected.addressLine1}, {selected.suburb} {selected.state} {selected.postcode}
                    </span>
                    <span aria-hidden="true" className="hidden h-3 w-px bg-[#CBD5E1] min-[360px]:inline-block" />
                    <span className="inline-flex min-w-0 items-center gap-1 break-all">
                      <Tag aria-hidden="true" className="size-3.5 shrink-0" />
                      {selected.siteCode}
                    </span>
                  </p>
                ) : null}
              </div>
              <div ref={setEditHost} />
              <div
                ref={tabBarRef}
                className="sticky top-14 z-10 -mx-4 flex gap-1 overflow-x-auto border-b border-[#E2E8F0] bg-white px-2 py-1 md:static md:mx-0 md:overflow-x-auto md:border-0 md:bg-transparent md:px-0 md:py-0"
                role="tablist"
                aria-label="Site sections"
              >
                {TABS.map((item) => {
                  const Icon = item.icon;
                  const current = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={current}
                      className={`flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1.5 text-[11px] font-medium md:min-h-0 md:flex-none md:flex-row md:rounded-lg md:px-3 md:py-2 md:text-sm ${
                        current ? tabAccent : "text-[#334155] hover:bg-slate-100"
                      }`}
                      onClick={() => chooseTab(item.id)}
                    >
                      <Icon aria-hidden="true" className="size-5 md:hidden" />
                      <span className="md:hidden">{item.shortLabel}</span>
                      <span className="hidden md:inline">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              {editingSite ? null : tab === "overview" ? (
                <div className={`flex flex-col ${compactBoard ? "gap-3" : "gap-4"}`}>
                  <div className={`order-1 grid grid-cols-2 ${compactBoard ? "gap-2" : "gap-3"} xl:grid-cols-4`}>
                    <Stat icon={CalendarClock} label={`${openShifts.length} ${openShifts.length === 1 ? "Shift" : "Shifts"}`} detail="On this site" tint={compactBoard ? "bg-[#D1FAE5] text-[#009E60]" : supervisorView ? "text-emerald-600 bg-emerald-50" : "text-sky-600 bg-sky-50"} compact={compactBoard} />
                    <Stat icon={Users} label={`${cleanerNames.length} ${cleanerNames.length === 1 ? "Cleaner" : "Cleaners"}`} detail="Assigned now" tint={compactBoard ? "bg-[#D1FAE5] text-[#009E60]" : supervisorView ? "text-emerald-600 bg-emerald-50" : "text-sky-600 bg-sky-50"} compact={compactBoard} />
                    <Stat icon={Clock} label={durationLabel} detail={durations.length === 1 ? "Per shift" : "Shift length"} tint={compactBoard ? "bg-[#D1FAE5] text-[#009E60]" : supervisorView ? "text-emerald-600 bg-emerald-50" : "text-sky-600 bg-sky-50"} compact={compactBoard} />
                    <button type="button" className={`border border-[#E2E8F0] bg-white text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none ${compactBoard ? "flex min-h-[68px] items-center gap-2 rounded-[12px] p-2.5" : "rounded-2xl p-4"}`} onClick={() => chooseTab("qr")}>
                      <span className={`inline-flex shrink-0 items-center justify-center rounded-lg ${compactBoard ? "size-8 bg-[#D1FAE5] text-[#009E60]" : `size-9 ${supervisorView ? "bg-emerald-50 text-emerald-600" : "bg-sky-50 text-sky-600"}`}`}>
                        <QrCode aria-hidden="true" className="size-5" />
                      </span>
                      <span className={compactBoard ? "min-w-0 flex-1" : ""}>
                        <span className={`block font-semibold text-slate-900 ${compactBoard ? "text-[14px] leading-5" : "mt-3 text-sm"}`}>Site QR code</span>
                        <span className={`block text-slate-500 ${compactBoard ? "text-[11px] leading-4" : "mt-1 text-xs"}`}>{qrRegistered ? "Active" : "Not created"}</span>
                      </span>
                      {compactBoard ? <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#475569]" /> : null}
                    </button>
                  </div>
                  <div className={`order-3 grid ${compactBoard ? "grid-cols-2 gap-2" : "gap-3 sm:grid-cols-2 xl:order-4 xl:grid-cols-4"}`}>
                    <QuickAction icon={Plus} label="Add shift" detail="Create a schedule" compact={compactBoard} onClick={() => chooseTab("shifts")} />
                    <QuickAction icon={UserPlus} label="Assign cleaner" detail="Put someone on a shift" compact={compactBoard} onClick={() => chooseTab("assignments")} />
                    <QuickAction icon={Mail} label="Invite cleaner" detail="Send a join link" compact={compactBoard} onClick={() => chooseTab("cleaners")} />
                    <QuickAction icon={QrCode} label="Print QR code" detail={qrRegistered ? "Open the code" : "Create a code first"} compact={compactBoard} onClick={() => chooseTab("qr")} />
                  </div>
                  <div className={`order-4 grid ${compactBoard ? "gap-2" : "gap-4"} lg:grid-cols-2 xl:order-3`}>
                    <div className={compactBoard ? "rounded-[12px] border border-[#E2E8F0] bg-white" : "rounded-2xl border border-slate-200 p-4"}>
                      <button
                        type="button"
                        className={`flex w-full items-center justify-between gap-2 text-left xl:pointer-events-none ${compactBoard ? "min-h-12 px-3 py-2" : ""}`}
                        aria-expanded={siteDetailsOpen}
                        onClick={() => setSiteDetailsOpen((open) => !open)}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {compactBoard ? <FileText aria-hidden="true" className="size-4 shrink-0 text-[#475569]" /> : null}
                          <h3 className="text-sm font-semibold text-slate-900">Site details</h3>
                        </span>
                        <ChevronDown aria-hidden="true" className={`size-4 text-slate-500 xl:hidden ${siteDetailsOpen ? "rotate-180" : ""}`} />
                      </button>
                      <div className={`${siteDetailsOpen ? "" : "hidden xl:block"} ${compactBoard ? "px-3 pb-3" : ""}`}>
                      <dl className="mt-3 flex flex-col gap-2 text-sm text-slate-600">
                        <div className="flex justify-between gap-3"><dt>Supervisor</dt><dd className="text-right text-slate-900">{selected.supervisorName || "No supervisor"}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Client</dt><dd className="text-right text-slate-900">{selected.clientName || "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Contact</dt><dd className="text-right text-slate-900">{selected.siteContactName || "—"}</dd></div>
                        {compactBoard ? <div className="flex justify-between gap-3"><dt>Contact email</dt><dd className="min-w-0 break-all text-right text-slate-900">{selected.siteContactEmail || "—"}</dd></div> : null}
                        <div className="flex justify-between gap-3"><dt>Phone</dt><dd className="text-right text-slate-900">{selected.phone || "—"}</dd></div>
                        {compactBoard ? <div className="flex justify-between gap-3"><dt>Address</dt><dd className="min-w-0 break-words text-right text-slate-900">{selected.addressLine1}{selected.addressLine2 ? `, ${selected.addressLine2}` : ""}, {selected.suburb} {selected.state} {selected.postcode}</dd></div> : null}
                        <div className="flex justify-between gap-3"><dt>Time zone</dt><dd className="text-right text-slate-900">{selected.timezone}</dd></div>
                        {compactBoard ? <div className="flex justify-between gap-3"><dt>Access instructions</dt><dd className="min-w-0 break-words text-right text-slate-900">{selected.accessInstructions || "—"}</dd></div> : null}
                      </dl>
                      {(role === "Owner" || role === "Receptionist") && supervisors !== null && supervisors.length > 0 ? (
                        <AssignSupervisor
                          sessionId={sessionId}
                          membershipId={membershipId}
                          siteId={selected.id}
                          siteName={selected.siteName}
                          supervisorName={selected.supervisorName}
                          supervisors={supervisors}
                          onAssigned={(supervisorName) => {
                            setSites((current) =>
                              current === null
                                ? current
                                : current.map((item) => (item.id === selected.id ? { ...item, supervisorName } : item)),
                            );
                          }}
                        />
                      ) : null}
                      {(role === "Owner" || role === "Receptionist") && supervisors !== null && supervisors.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">No active supervisors are in this business.</p>
                      ) : null}
                      {supervisorView ? (
                        <p className="mt-3 text-sm text-slate-500">Only the owner can change the supervisor for this site.</p>
                      ) : null}
                      </div>
                    </div>
                    <div className={compactBoard ? "rounded-[12px] border border-[#E2E8F0] bg-white" : "rounded-2xl border border-slate-200 p-4"}>
                      <div className={`flex items-center justify-between gap-2 ${compactBoard ? "min-h-12 px-3 py-2" : ""}`}>
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left xl:pointer-events-none"
                          aria-expanded={shiftSummaryOpen}
                          onClick={() => setShiftSummaryOpen((open) => !open)}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            {compactBoard ? <Calendar aria-hidden="true" className="size-4 shrink-0 text-[#475569]" /> : null}
                            <h3 className="text-sm font-semibold text-slate-900">Shifts</h3>
                          </span>
                          <ChevronDown aria-hidden="true" className={`size-4 text-slate-500 xl:hidden ${shiftSummaryOpen ? "rotate-180" : ""}`} />
                        </button>
                        <button type="button" className={`min-h-11 shrink-0 px-1 text-sm font-medium ${compactBoard ? "text-[#009E60]" : "text-sky-700"}`} onClick={() => chooseTab("shifts")}>Add shift</button>
                      </div>
                      <div className={`${shiftSummaryOpen ? "" : "hidden xl:block"} ${compactBoard ? "px-3 pb-3" : ""}`}>
                      {openShifts.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">No open shifts on this site.</p>
                      ) : (
                        <ul className="mt-3 flex flex-col gap-2">
                          {openShifts.slice(0, 3).map((shift) => (
                            <li key={shift.id} className="flex items-center justify-between gap-3 text-sm">
                              <span>
                                <span className="font-medium text-slate-900">{shift.shiftName}</span>
                                <span className="mt-0.5 block text-xs text-slate-500">{shift.days.map((day) => DAY_SHORT[day]).join(", ")}</span>
                              </span>
                              <span className="text-slate-600">{shift.plannedStartTime ?? "—"} · {shift.expectedDurationMinutes} min</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
              {editingSite ? null : tab === "shifts" ? (
                <div className="flex flex-col gap-4">
                  {selected.status === "INACTIVE" ? (
                    <InactiveSiteBanner
                      sessionId={sessionId}
                      membershipId={membershipId}
                      siteId={selected.id}
                      description="Shifts cannot be changed while this site is inactive."
                      canActivate={role === "Owner" || role === "Supervisor" || role === "Receptionist"}
                      onReactivated={(status) => {
                        setSites((current) =>
                          current === null
                            ? current
                            : current.map((item) => (item.id === selected.id ? { ...item, status } : item)),
                        );
                      }}
                    />
                  ) : null}
                  {shiftListError ? null : shifts === null ? (
                    <p role="status" className="text-sm text-slate-500">Loading shifts…</p>
                  ) : (
                    <ShiftCardList
                      shifts={selectedShifts}
                      sessionId={sessionId}
                      membershipId={membershipId}
                      siteId={selected.id}
                      siteName={selected.siteName}
                      siteInactive={selected.status === "INACTIVE"}
                      siteTimezone={selected.timezone}
                      canCreate={selected.status !== "INACTIVE"}
                      onChanged={reloadShifts}
                    />
                  )}
                </div>
              ) : null}
              {editingSite ? null : tab === "assignments" ? (
                shifts === null && !shiftListError ? (
                  <p role="status" className="text-sm text-slate-500">Loading assignments…</p>
                ) : (
                  <AssignmentList
                    shifts={selectedShifts}
                    sessionId={sessionId}
                    membershipId={membershipId}
                    siteId={selected.id}
                    cleaners={cleaners ?? []}
                    siteInactive={selected.status === "INACTIVE"}
                    canActivate={role === "Owner" || role === "Supervisor" || role === "Receptionist"}
                    onChanged={reloadShifts}
                    onSiteReactivated={(status) => {
                      setSites((current) =>
                        current === null
                          ? current
                          : current.map((item) => (item.id === selected.id ? { ...item, status } : item)),
                      );
                    }}
                  />
                )
              ) : null}
              {editingSite ? null : tab === "qr" ? (
                qrListError ? null : activeQrLabels === null ? (
                  <p role="status" className="text-sm text-slate-500">Loading site code…</p>
                ) : (
                  <div className="flex flex-col gap-4">
                    {selected.status === "INACTIVE" ? (
                      <InactiveSiteBanner
                        sessionId={sessionId}
                        membershipId={membershipId}
                        siteId={selected.id}
                        description="QR codes stay with the site, and a new code is not issued while it is inactive."
                        canActivate={role === "Owner" || role === "Supervisor" || role === "Receptionist"}
                        onReactivated={(status) => {
                          setSites((current) =>
                            current === null
                              ? current
                              : current.map((item) => (item.id === selected.id ? { ...item, status } : item)),
                          );
                        }}
                      />
                    ) : null}
                    <RegisterSiteQr
                      sessionId={sessionId}
                      membershipId={membershipId}
                      siteId={selected.id}
                      siteName={selected.siteName}
                      registered={qrRegistered}
                      currentToken={qrToken}
                      siteActive={selected.status === "ACTIVE"}
                      canRegister={selected.status !== "INACTIVE"}
                      onRegistered={(nextToken) => {
                        setActiveQrLabels((current) => {
                          const rows = current ?? [];
                          const existing = rows.find((item) => item.siteId === selected.id);
                          const token = nextToken ?? existing?.token ?? null;
                          return existing !== undefined
                            ? rows.map((item) => (item.siteId === selected.id ? { ...item, token } : item))
                            : [...rows, { siteId: selected.id, token }];
                        });
                      }}
                    />
                    <ReplaceSiteQr
                      sessionId={sessionId}
                      membershipId={membershipId}
                      siteId={selected.id}
                      siteName={selected.siteName}
                      registered={qrRegistered}
                      pending={pendingReplacements?.find((item) => item.siteId === selected.id) ?? null}
                      siteActive={selected.status === "ACTIVE"}
                      canReplace={selected.status !== "INACTIVE"}
                      onStarted={(replacement) => {
                        setPendingReplacements((current) => [
                          ...(current ?? []).filter((item) => item.siteId !== selected.id),
                          { id: replacement.id, siteId: selected.id, labelNumber: replacement.labelNumber, token: replacement.token },
                        ]);
                      }}
                      onFinished={(promotedToken) => {
                        setPendingReplacements((current) => (current ?? []).filter((item) => item.siteId !== selected.id));
                        if (promotedToken !== undefined) {
                          setActiveQrLabels((current) => {
                            const rows = current ?? [];
                            return rows.some((item) => item.siteId === selected.id)
                              ? rows.map((item) => (item.siteId === selected.id ? { ...item, token: promotedToken } : item))
                              : [...rows, { siteId: selected.id, token: promotedToken }];
                          });
                        }
                      }}
                    />
                  </div>
                )
              ) : null}
              {editingSite ? null : tab === "cleaners" ? (
                <SiteCleanersTab
                  shifts={selectedShifts}
                  loading={shifts === null && !shiftListError}
                  sessionId={sessionId}
                  membershipId={membershipId}
                  disabled={disabled}
                />
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function SiteStatusPill({ status, compact = false }: { status: SiteStatus; compact?: boolean }) {
  const tone = status === "ACTIVE"
    ? "bg-[#D1FAE5] text-[#047857]"
    : status === "DRAFT"
      ? "bg-amber-50 text-amber-700"
      : compact
        ? "bg-[#FEE2E2] text-[#B91C1C]"
        : "bg-slate-100 text-slate-600";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${compact ? "text-[11px]" : "text-xs"} ${tone}`}>
      {compact && status === "ACTIVE" ? <CircleCheck aria-hidden="true" className="size-3.5" /> : null}
      {compact && status === "INACTIVE" ? <CircleMinus aria-hidden="true" className="size-3.5" /> : null}
      {STATUS_LABELS[status]}
    </span>
  );
}

function Stat({
  icon: Icon,
  label,
  detail,
  tint,
  compact = false,
}: {
  icon: typeof CalendarClock;
  label: string;
  detail: string;
  tint: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex min-h-[68px] items-center gap-2 rounded-[12px] border border-[#E2E8F0] bg-white p-2.5">
        <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${tint}`}>
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <span className="min-w-0">
          <p className="text-[14px] leading-5 font-semibold break-words text-[#0F172A]">{label}</p>
          <p className="text-[11px] leading-4 text-[#64748B]">{detail}</p>
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <span className={`inline-flex size-9 items-center justify-center rounded-lg ${tint}`}>
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-900">{label}</p>
      <p className="text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function QuickAction({
  icon: Icon,
  label,
  detail,
  compact = false,
  onClick,
}: {
  icon: typeof Plus;
  label: string;
  detail: string;
  compact?: boolean;
  onClick: () => void;
}) {
  if (compact) {
    return (
      <button type="button" className="flex min-h-[68px] items-center gap-2 rounded-[12px] border border-[#D1FAE5] bg-[#F0FDF4] p-2.5 text-left hover:bg-[#D1FAE5] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={onClick}>
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#D1FAE5] text-[#009E60]">
          <Icon aria-hidden="true" className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-[13px] leading-5 font-semibold break-words text-[#0F172A]">{label}</span>
          <span className="block text-[11px] leading-4 text-[#64748B]">{detail}</span>
        </span>
      </button>
    );
  }
  return (
    <button type="button" className="rounded-xl border border-[#E2E8F0] bg-[#ECFDF5] px-3 py-3 text-left hover:bg-[#D1FAE5]" onClick={onClick}>
      <span className="mb-2 inline-flex size-8 items-center justify-center rounded-lg bg-[#D1FAE5] text-[#009E60]">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="block text-sm font-semibold text-slate-900">{label}</span>
      <span className="block text-xs text-slate-500">{detail}</span>
    </button>
  );
}

function readSiteNavigation(): { siteId: string | null; tab: BoardTab } {
  const params = new URLSearchParams(window.location.search);
  const siteId = params.get("site")?.trim() ?? "";
  const tab = params.get("tab");
  return {
    siteId: siteId === "" ? null : siteId,
    tab: TAB_IDS.includes(tab as BoardTab) ? (tab as BoardTab) : "overview",
  };
}

function useCompactBoard(): boolean {
  const [compact, setCompact] = useState(() => !window.matchMedia("(min-width: 1280px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const apply = () => setCompact(!query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return compact;
}

export async function requestSites(
  sessionId: string,
  membershipId: string,
): Promise<{ sites: Site[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; sites?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; sites?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.sites)) {
    const sites: Site[] = [];
    for (const item of body.sites) {
      const site = readSite(item);
      if (site !== null) sites.push(site);
    }
    return { sites };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

export async function requestShifts(
  sessionId: string,
  membershipId: string,
): Promise<{ shifts: SiteShift[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; shifts?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; shifts?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.shifts)) {
    const shifts: SiteShift[] = [];
    for (const item of body.shifts) {
      const shift = readShift(item);
      if (shift !== null) shifts.push(shift);
    }
    return { shifts };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

const SHIFT_DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;

function readShift(value: unknown): SiteShift | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const status = record["status"];
  const days = readShiftDays(record["days"]);
  if (
    typeof record["id"] !== "string" ||
    typeof record["siteId"] !== "string" ||
    typeof record["shiftName"] !== "string" ||
    typeof record["expectedDurationMinutes"] !== "number" ||
    typeof record["effectiveFrom"] !== "string" ||
    days === null ||
    (status !== "ACTIVE" && status !== "PAUSED" && status !== "CANCELLED")
  ) {
    return null;
  }
  const plannedStartTime = record["plannedStartTime"];
  const effectiveTo = record["effectiveTo"];
  if (plannedStartTime !== null && typeof plannedStartTime !== "string") return null;
  if (effectiveTo !== null && typeof effectiveTo !== "string") return null;
  if (!Array.isArray(record["assignments"])) return null;
  const assignments: ShiftAssignment[] = [];
  for (const item of record["assignments"]) {
    const assignment = readShiftAssignment(item);
    if (assignment === null) return null;
    assignments.push(assignment);
  }
  return {
    id: record["id"],
    siteId: record["siteId"],
    shiftName: record["shiftName"],
    days,
    plannedStartTime,
    expectedDurationMinutes: record["expectedDurationMinutes"],
    effectiveFrom: record["effectiveFrom"],
    effectiveTo,
    status,
    assignments,
  };
}

function readShiftDays(value: unknown): ShiftDay[] | null {
  if (!Array.isArray(value)) return null;
  const days: ShiftDay[] = [];
  for (const day of value) {
    if (!SHIFT_DAYS.includes(day as ShiftDay)) return null;
    days.push(day as ShiftDay);
  }
  return days;
}

function readShiftAssignment(value: unknown): ShiftAssignment | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const assignmentStatus = record["assignmentStatus"];
  if (
    typeof record["id"] !== "string" ||
    typeof record["cleanerUserId"] !== "string" ||
    typeof record["cleanerName"] !== "string" ||
    typeof record["cleanerEmail"] !== "string" ||
    typeof record["startDate"] !== "string" ||
    (assignmentStatus !== "ACTIVE" && assignmentStatus !== "PAUSED" && assignmentStatus !== "ENDED")
  ) {
    return null;
  }
  const endDate = record["endDate"];
  if (endDate !== null && typeof endDate !== "string") return null;
  return {
    id: record["id"],
    cleanerUserId: record["cleanerUserId"],
    cleanerName: record["cleanerName"],
    cleanerEmail: record["cleanerEmail"],
    startDate: record["startDate"],
    endDate,
    assignmentStatus,
  };
}

async function requestReplacements(
  sessionId: string,
  membershipId: string,
): Promise<{ replacements: PendingReplacement[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/qr/replacements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; replacements?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; replacements?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.replacements)) {
    const replacements: PendingReplacement[] = [];
    for (const item of body.replacements) {
      const replacement = readReplacement(item);
      if (replacement !== null) replacements.push(replacement);
    }
    return { replacements };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readReplacement(value: unknown): PendingReplacement | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record["id"] !== "string" ||
    typeof record["siteId"] !== "string" ||
    typeof record["labelNumber"] !== "number"
  ) {
    return null;
  }
  return {
    id: record["id"],
    siteId: record["siteId"],
    labelNumber: record["labelNumber"],
    token: typeof record["token"] === "string" ? record["token"] : null,
  };
}

function readSite(value: unknown): Site | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const status = record["status"];
  if (
    typeof record["id"] !== "string" ||
    typeof record["siteCode"] !== "string" ||
    typeof record["siteName"] !== "string" ||
    typeof record["addressLine1"] !== "string" ||
    typeof record["suburb"] !== "string" ||
    typeof record["state"] !== "string" ||
    typeof record["postcode"] !== "string" ||
    typeof record["country"] !== "string" ||
    typeof record["timezone"] !== "string" ||
    (status !== "DRAFT" && status !== "ACTIVE" && status !== "INACTIVE")
  ) {
    return null;
  }
  const addressLine2 = optionalString(record["addressLine2"]);
  const clientName = optionalString(record["clientName"]);
  const siteContactName = optionalString(record["siteContactName"]);
  const siteContactEmail = optionalString(record["siteContactEmail"]);
  const phone = optionalString(record["phone"]);
  const accessInstructions = optionalString(record["accessInstructions"]);
  const supervisorName = optionalString(record["supervisorName"]);
  if (
    addressLine2 === undefined ||
    clientName === undefined ||
    siteContactName === undefined ||
    siteContactEmail === undefined ||
    phone === undefined ||
    accessInstructions === undefined ||
    supervisorName === undefined
  ) {
    return null;
  }
  return {
    id: record["id"],
    siteCode: record["siteCode"],
    siteName: record["siteName"],
    clientName,
    addressLine1: record["addressLine1"],
    addressLine2,
    suburb: record["suburb"],
    state: record["state"],
    postcode: record["postcode"],
    country: record["country"],
    siteContactName,
    siteContactEmail,
    phone,
    timezone: record["timezone"],
    accessInstructions,
    status,
    supervisorName,
  };
}

async function requestQrLabels(
  sessionId: string,
  membershipId: string,
): Promise<{ labels: ActiveSiteQr[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/qr/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; labels?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; labels?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.labels)) {
    const labels: ActiveSiteQr[] = [];
    for (const item of body.labels) {
      if (item === null || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      if (typeof record["siteId"] === "string") {
        labels.push({
          siteId: record["siteId"],
          token: typeof record["token"] === "string" ? record["token"] : null,
        });
      }
    }
    return { labels };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestCleaners(
  sessionId: string,
  membershipId: string,
): Promise<{ cleaners: CleanerChoice[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/cleaners`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; cleaners?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; cleaners?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.cleaners)) {
    const cleaners: CleanerChoice[] = [];
    for (const item of body.cleaners) {
      if (item === null || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      if (typeof record["userId"] === "string" && typeof record["name"] === "string") {
        const cleaner: CleanerChoice = { userId: record["userId"], name: record["name"] };
        if (typeof record["email"] === "string") cleaner.email = record["email"];
        cleaners.push(cleaner);
      }
    }
    return { cleaners };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestSupervisors(
  sessionId: string,
  membershipId: string,
): Promise<{ supervisors: SupervisorChoice[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/supervisors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; supervisors?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; supervisors?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.supervisors)) {
    const supervisors: SupervisorChoice[] = [];
    for (const item of body.supervisors) {
      if (item === null || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      if (typeof record["userId"] === "string" && typeof record["name"] === "string") {
        supervisors.push({ userId: record["userId"], name: record["name"] });
      }
    }
    return { supervisors };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function optionalString(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  return value;
}
