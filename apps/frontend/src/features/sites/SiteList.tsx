import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  Clock,
  ContactRound,
  Ellipsis,
  Filter,
  Globe,
  Hash,
  House,
  Mail,
  MapPin,
  Phone,
  Plus,
  QrCode,
  ShieldUser,
  UserPlus,
  Users,
  X,
} from "lucide-react";

import { ENTITY_ILLUSTRATIONS } from "@/assets/illustrations";
import { EntityHeader, SiteCodeBadge } from "@/components/entity-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageNotificationHost } from "../shell/page-notification";
import {
  SiteDetailTabs,
  SiteEmptyState,
  SiteFilterSelect,
  SiteSearchField,
  SiteSelectionCard,
  SiteStatusBadge,
} from "./site-board";
import {
  OverviewSkeleton,
  OverviewSummaryCard,
  SiteActionButton,
  SiteActionsPanel,
  SiteInfoPanel,
  SiteSectionPanel,
} from "./site-overview";
import { shell } from "../../shell";
import { type CleanerChoice } from "./AssignCleaner";
import { CreateSite } from "./CreateSite";
import { DeactivateSite } from "./DeactivateSite";
import { InactiveSiteBanner } from "./ReactivateSite";
import { SiteCleanersTab } from "./SiteCleanersTab";
import { SiteSupervisorsTab } from "./SiteSupervisorsTab";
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

type BoardTab = "overview" | "shifts" | "assignments" | "qr" | "cleaners" | "supervisors";
type StatusFilter = "ALL" | SiteStatus;

const TABS: Array<{ id: BoardTab; label: string; shortLabel: string; icon: typeof House }> = [
  { id: "overview", label: "Overview", shortLabel: "Overview", icon: House },
  { id: "shifts", label: "Shifts", shortLabel: "Shifts", icon: CalendarDays },
  { id: "assignments", label: "Assignments", shortLabel: "Assign", icon: ClipboardList },
  { id: "qr", label: "QR code", shortLabel: "QR", icon: QrCode },
  { id: "cleaners", label: "Cleaners", shortLabel: "Cleaners", icon: Users },
  { id: "supervisors", label: "Supervisors", shortLabel: "Supervisors", icon: ShieldUser },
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
  const canManageSupervisors = role === "Owner" || role === "Receptionist";
  const canReplaceQr = role === "Owner" || role === "Supervisor";
  const initialNav = readSiteNavigation(canManageSupervisors);
  const [selectedId, setSelectedId] = useState<string | null>(initialNav.siteId);
  const [tab, setTab] = useState<BoardTab>(initialNav.tab);
  const [detailsOpen, setDetailsOpen] = useState(initialNav.siteId !== null);
  const [addingSite, setAddingSite] = useState(() => role === "Owner" && new URLSearchParams(window.location.search).get("add") === "site");
  useEffect(() => {
    if (role !== "Owner") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("add") !== "site") return;
    url.searchParams.delete("add");
    window.history.replaceState(window.history.state, "", url);
  }, [role]);
  const [moreOpen, setMoreOpen] = useState(false);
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
  const visibleTabs = canManageSupervisors ? TABS : TABS.filter((item) => item.id !== "supervisors");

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
      const next = readSiteNavigation(canManageSupervisors);
      setSelectedId(next.siteId);
      if (next.siteId !== null) setTab(next.tab);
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

  function chooseSite(siteId: string, nextTab?: BoardTab) {
    if (listRef.current) listScroll.current = listRef.current.scrollTop;
    pageScroll.current = window.scrollY;
    const openingFromList = compactBoard && !detailsOpen;
    const resolvedTab = availableTab(nextTab ?? tab, canManageSupervisors);
    setSelectedId(siteId);
    setTab(resolvedTab);
    setMoreOpen(false);
    setDetailsOpen(true);
    setEditingSite(false);
    if (openingFromList) detailsFromList.current = true;
    writeNavigation(siteId, resolvedTab, openingFromList ? "push" : "replace");
    if (openingFromList) window.scrollTo(0, 0);
  }

  function chooseTab(nextTab: BoardTab) {
    const resolvedTab = availableTab(nextTab, canManageSupervisors);
    setTab(resolvedTab);
    const siteId = selectedId ?? selected?.id ?? null;
    if (siteId !== null) writeNavigation(siteId, resolvedTab, "replace");
  }

  function closeDetails() {
    setDetailsOpen(false);
    setMoreOpen(false);
    if (detailsFromList.current) {
      detailsFromList.current = false;
      window.history.back();
    } else {
      writeNavigation(null, tab, "replace");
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
      <PageNotificationHost />
      {addingSite && !(compactBoard && detailsOpen) ? (
        <CreateSite
          sessionId={sessionId}
          membershipId={membershipId}
          disabled={disabled}
          onCancel={() => setAddingSite(false)}
          onCreated={() => {
            setAddingSite(false);
            onSiteCreated?.();
          }}
        />
      ) : null}
      {sites === null && error === null ? (
        <>
          <p role="status" className="sr-only">Loading sites…</p>
          <OverviewSkeleton />
        </>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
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
        <SiteEmptyState
          icon={Building2}
          title={supervisorView ? "No sites are assigned to you." : "No sites yet"}
          description={supervisorView ? "Sites assigned to you will appear here." : "Add the first site to start shifts and QR codes."}
        />
      ) : null}
      {sites !== null && sites.length > 0 ? (
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div
            ref={listRef}
            className={`flex min-w-0 max-w-full flex-col gap-3 ${compactBoard ? "" : "rounded-2xl border border-border bg-card p-3"} ${compactBoard && detailsOpen ? "hidden" : ""}`}
          >
            <div className="flex flex-wrap gap-2">
              <SiteSearchField value={query} onChange={setQuery} />
              <SiteFilterSelect label="Site status" icon={Filter} value={statusFilter} onChange={(value) => setStatusFilter(value as StatusFilter)}>
                <option value="ALL">{compactBoard ? "All" : "All status"}</option>
                <option value="ACTIVE">Active</option>
                <option value="DRAFT">Draft</option>
                <option value="INACTIVE">Inactive</option>
              </SiteFilterSelect>
            </div>
            {visibleSites.length === 0 ? (
              <p className="px-1 py-6 text-sm text-muted-foreground">No sites match that search.</p>
            ) : (
              <ul className="flex min-w-0 flex-col gap-2">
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
                      <SiteSelectionCard
                        name={site.siteName}
                        location={`${site.suburb} ${site.state} ${site.postcode}`}
                        badge={<SiteStatusBadge status={site.status} />}
                        meta={(
                          <>
                            <span>{count} {count === 1 ? "shift" : "shifts"}</span>
                            <span>{people > 0 ? `${people} ${people === 1 ? "cleaner" : "cleaners"}` : "No cleaner"}</span>
                          </>
                        )}
                        selected={current}
                        showChevron={compactBoard}
                        onClick={() => chooseSite(site.id)}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {selected === null ? null : (
            <div className={`@container flex min-w-0 flex-col ${compactBoard ? "gap-3" : "gap-4"} ${compactBoard ? "" : "rounded-2xl border border-border bg-card p-4 sm:p-5"} ${compactBoard && !detailsOpen ? "hidden" : ""}`}>
              <EntityHeader
                icon={Building2}
                title={selected.siteName}
                badge={<SiteStatusBadge status={selected.status} />}
                metadata={(
                  <>
                    <span className="flex min-w-0 max-w-full items-start gap-1 break-words">
                      <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      {siteAddress(selected)}
                    </span>
                    <SiteCodeBadge code={selected.siteCode} />
                  </>
                )}
                actions={(
                  <>
                    <UpdateSite
                      key={selected.id}
                      sessionId={sessionId}
                      membershipId={membershipId}
                      site={selected}
                      triggerLabel="Edit site"
                      buttonClassName="h-11 min-w-11 rounded-lg border-border bg-card px-3 text-foreground"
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
                        aria-label="Site actions"
                        aria-expanded={moreOpen}
                        aria-haspopup="menu"
                        className="inline-flex size-11 items-center justify-center rounded-[10px] border border-border bg-card text-foreground hover:bg-secondary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        onClick={() => setMoreOpen((open) => !open)}
                      >
                        <Ellipsis aria-hidden="true" className="size-5" />
                      </button>
                      {moreOpen ? (
                        <div role="menu" className="absolute right-0 z-30 mt-1 min-w-[210px] max-w-[calc(100vw-1.5rem)] rounded-[12px] border border-border bg-card p-1.5 shadow-md">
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
                            <p className="px-3 py-2 text-sm text-muted-foreground">This site is inactive. Shifts and QR codes stay as they were.</p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </>
                )}
                illustrationSrc={ENTITY_ILLUSTRATIONS.sites}
              />
              <div ref={setEditHost} />
              <div ref={tabBarRef}>
                <SiteDetailTabs tabs={visibleTabs} current={tab} label="Site sections" onChange={chooseTab} />
              </div>
              {editingSite ? null : tab === "overview" ? (
                <div className={`flex flex-col ${compactBoard ? "gap-3" : "gap-4"}`}>
                  <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                    <OverviewSummaryCard icon={CalendarDays} label="Shifts" value={String(openShifts.length)} detail="On this site" tone="mint" />
                    <OverviewSummaryCard icon={Users} label="Cleaners" value={String(cleanerNames.length)} detail="Assigned now" tone="blue" />
                    <OverviewSummaryCard icon={Clock} label="Shift length" value={durationLabel} detail={durations.length === 1 ? "Per shift" : "Shift length"} tone="cream" />
                    <OverviewSummaryCard icon={QrCode} label="Site QR code" value={qrRegistered ? "Active" : "Not created"} detail={qrRegistered ? "Ready to print" : "No active code"} tone="lavender" onClick={() => chooseTab("qr")} />
                  </div>
                  <div className="grid gap-4 @min-[52rem]:grid-cols-2">
                    <div>
                      <SiteInfoPanel fields={managementInfoFields(selected, canManageSupervisors, () => chooseTab("supervisors"))} />
                      {supervisorView ? (
                        <p className="mt-2 text-sm text-muted-foreground">Only the owner or receptionist can change the supervisor for this site.</p>
                      ) : null}
                    </div>
                    <SiteSectionPanel
                      icon={CalendarDays}
                      title="Shifts"
                      action={<button type="button" className="min-h-11 shrink-0 px-1 text-sm font-medium text-primary" onClick={() => chooseTab("shifts")}>Add shift</button>}
                    >
                      {openShifts.length === 0 ? (
                        <SiteEmptyState
                          icon={CalendarDays}
                          title="No shifts scheduled"
                          description="Add a shift to start assigning cleaners to this site."
                          action={<button type="button" className="text-sm font-medium text-primary" onClick={() => chooseTab("shifts")}>Add shift</button>}
                        />
                      ) : (
                        <ul className="flex flex-col gap-2">
                          {openShifts.slice(0, 3).map((shift) => {
                            const assigned = new Set(shift.assignments.filter((item) => item.assignmentStatus !== "ENDED").map((item) => item.cleanerName)).size;
                            return (
                              <li key={shift.id} className="rounded-xl border border-border bg-surface-subtle px-3 py-2.5">
                                <div className="flex items-start justify-between gap-3">
                                  <span className="min-w-0">
                                    <span className="block text-sm font-semibold text-foreground">{shift.shiftName}</span>
                                    <span className="mt-0.5 block text-xs text-muted-foreground">{shift.days.map((day) => DAY_SHORT[day]).join(", ")}</span>
                                  </span>
                                  <span className="shrink-0 text-xs text-muted-foreground">{shift.plannedStartTime ?? "—"} · {shift.expectedDurationMinutes} min</span>
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">{assigned === 0 ? "No cleaner assigned" : `${assigned} ${assigned === 1 ? "cleaner" : "cleaners"} assigned`}</p>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </SiteSectionPanel>
                  </div>
                  <SiteActionsPanel>
                    <SiteActionButton icon={Plus} label="Add shift" detail="Create a schedule" onClick={() => chooseTab("shifts")} />
                    <SiteActionButton icon={UserPlus} label="Assign cleaner" detail="Put someone on a shift" onClick={() => chooseTab("assignments")} />
                    <SiteActionButton icon={Mail} label="Invite cleaner" detail="Send a join link" onClick={() => chooseTab("cleaners")} />
                    <SiteActionButton icon={QrCode} label="View site QR code" detail={qrRegistered ? "Open the code" : "Create a code first"} onClick={() => chooseTab("qr")} />
                  </SiteActionsPanel>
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
                      canReplace={canReplaceQr && selected.status !== "INACTIVE"}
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
              {editingSite || !canManageSupervisors ? null : tab === "supervisors" ? (
                <SiteSupervisorsTab
                  sessionId={sessionId}
                  membershipId={membershipId}
                  siteId={selected.id}
                  siteName={selected.siteName}
                  disabled={disabled}
                  onAssigned={(supervisorName) => {
                    setSites((current) =>
                      current === null
                        ? current
                        : current.map((item) => (item.id === selected.id ? { ...item, supervisorName } : item)),
                    );
                  }}
                />
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function SiteStatusPill({ status }: { status: SiteStatus; compact?: boolean }) {
  return <SiteStatusBadge status={status} />;
}

function siteAddress(site: Site): string {
  return [site.addressLine1, site.addressLine2, `${site.suburb} ${site.state} ${site.postcode}`, site.country]
    .filter((part) => part !== null && part.trim() !== "")
    .join(", ");
}

function managementInfoFields(site: Site, canManageSupervisors: boolean, onManageSupervisor: () => void) {
  const supervisorName = site.supervisorName?.trim() ?? "";
  return [
    { id: "name", icon: Building2, label: "Site name", value: site.siteName, className: "order-1 md:order-1 md:border-r" },
    { id: "address", icon: MapPin, label: "Address", value: siteAddress(site), className: "order-2 md:order-2" },
    { id: "code", icon: Hash, label: "Site code", value: site.siteCode, className: "order-3 md:order-3 md:border-r" },
    {
      id: "supervisor",
      icon: ShieldUser,
      label: "Assigned supervisor",
      value: (
        <span className="flex flex-col gap-1">
          {supervisorName === "" ? <span>Not assigned</span> : (
            <span className="flex items-center gap-2">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-overview-icon text-xs font-semibold text-primary">
                {supervisorName.slice(0, 2).toUpperCase()}
              </span>
              <span>{supervisorName}</span>
            </span>
          )}
          {canManageSupervisors ? (
            <button type="button" className="self-start text-sm font-medium text-primary hover:underline" onClick={onManageSupervisor}>
              {supervisorName === "" ? "Assign supervisor" : "Manage supervisor"}
            </button>
          ) : null}
        </span>
      ),
      className: "order-4 md:order-4",
    },
    { id: "client", icon: BriefcaseBusiness, label: "Client", value: site.clientName?.trim() ? site.clientName : "Not provided", className: "order-5 md:order-5 md:border-r" },
    { id: "phone", icon: Phone, label: "Phone number", value: site.phone?.trim() ? site.phone : "Not provided", className: "order-6 md:order-6" },
    { id: "contact", icon: ContactRound, label: "Contact person", value: site.siteContactName?.trim() ? site.siteContactName : "Not provided", className: "order-7 md:order-7 md:border-r" },
    { id: "timezone", icon: Globe, label: "Time zone", value: site.timezone, className: "order-8 md:order-8" },
    { id: "email", icon: Mail, label: "Contact email", value: site.siteContactEmail?.trim() ? site.siteContactEmail : "Not provided", className: "order-9 md:order-9 md:border-r" },
    { id: "access", icon: MapPin, label: "Access instructions", value: site.accessInstructions?.trim() ? site.accessInstructions : "Not provided", className: "order-10 md:col-span-2 md:order-10" },
  ];
}

function availableTab(tab: BoardTab, canManageSupervisors: boolean): BoardTab {
  return tab === "supervisors" && !canManageSupervisors ? "overview" : tab;
}

function readSiteNavigation(canManageSupervisors: boolean): { siteId: string | null; tab: BoardTab } {
  const params = new URLSearchParams(window.location.search);
  const siteId = params.get("site")?.trim() ?? "";
  const tab = params.get("tab");
  const allowed = TAB_IDS.includes(tab as BoardTab) ? (tab as BoardTab) : "overview";
  return {
    siteId: siteId === "" ? null : siteId,
    tab: availableTab(allowed, canManageSupervisors),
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

function optionalString(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  return value;
}
