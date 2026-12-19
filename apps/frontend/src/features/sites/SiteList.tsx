import { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  CalendarClock,
  Clock,
  MapPin,
  Plus,
  QrCode,
  Search,
  UserPlus,
  Users,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";
import { InviteCleaner } from "../staff/InviteCleaner";
import { type CleanerChoice } from "./AssignCleaner";
import { AssignSupervisor, type SupervisorChoice } from "./AssignSupervisor";
import { CancelShift } from "./CancelShift";
import { CreateShift } from "./CreateShift";
import { CreateSite } from "./CreateSite";
import { DeactivateSite } from "./DeactivateSite";
import { RegisterSiteQr } from "./RegisterSiteQr";
import { ReplaceSiteQr } from "./ReplaceSiteQr";
import { UpdateShift } from "./UpdateShift";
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

type ShiftDay = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
type BoardTab = "overview" | "shifts" | "assignments" | "qr" | "cleaners";
type StatusFilter = "ALL" | SiteStatus;

type ShiftAssignment = {
  id: string;
  cleanerUserId: string;
  cleanerName: string;
  cleanerEmail: string;
  startDate: string;
  endDate: string | null;
  assignmentStatus: "ACTIVE" | "PAUSED" | "ENDED";
};

type SiteShift = {
  id: string;
  siteId: string;
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string | null;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
  assignments: ShiftAssignment[];
};

const DAY_SHORT: Record<ShiftDay, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};

const TABS: Array<{ id: BoardTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "shifts", label: "Shifts" },
  { id: "assignments", label: "Assignments" },
  { id: "qr", label: "QR code" },
  { id: "cleaners", label: "Cleaners" },
];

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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<BoardTab>("overview");
  const [addingSite, setAddingSite] = useState(false);
  const [createdNote, setCreatedNote] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const supervisorView = role === "Supervisor";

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
    if (role === "Owner" || role === "Supervisor") {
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
    if (role !== "Owner") {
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
  const selected = sites?.find((site) => site.id === selectedId) ?? visibleSites[0] ?? null;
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
  const tabAccent = supervisorView ? "bg-emerald-600 text-white" : "bg-[#1d4ed8] text-white";

  function chooseSite(siteId: string) {
    setSelectedId(siteId);
    setTab("overview");
    setMoreOpen(false);
  }

  function reloadShifts() {
    setShiftKey((value) => value + 1);
  }

  return (
    <section className="flex flex-col gap-5" aria-busy={sites === null && error === null}>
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
          <Button type="button" variant="outline" onClick={() => setTab("cleaners")}>
            <UserPlus aria-hidden="true" />
            <span>Invite cleaner</span>
          </Button>
          <Button type="button" disabled={disabled} onClick={() => setAddingSite((open) => !open)}>
            <Plus aria-hidden="true" />
            <span>{addingSite ? "Close" : "Add site"}</span>
          </Button>
        </div>
      </div>
      {createdNote !== null ? (
        <p role="status" className="text-sm text-slate-600">{createdNote}</p>
      ) : null}
      {addingSite ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <CreateSite
            sessionId={sessionId}
            membershipId={membershipId}
            disabled={disabled}
            onCreated={() => {
              setCreatedNote("The site was created.");
              setAddingSite(false);
              onSiteCreated?.();
            }}
          />
        </div>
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
      {role === "Owner" && supervisorListError ? (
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
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                <Input
                  aria-label="Search sites"
                  className="pl-9"
                  placeholder="Search sites..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <select
                aria-label="Site status"
                className="h-11 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              >
                <option value="ALL">All status</option>
                <option value="ACTIVE">Active</option>
                <option value="DRAFT">Draft</option>
                <option value="INACTIVE">Inactive</option>
              </select>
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
                  const current = selected?.id === site.id;
                  return (
                    <li key={site.id}>
                      <button
                        type="button"
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left ${current ? selectedAccent : "border-slate-200 bg-white hover:bg-slate-50"}`}
                        aria-current={current ? "true" : undefined}
                        onClick={() => chooseSite(site.id)}
                      >
                        <span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg ${supervisorView ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"}`}>
                          <Building2 aria-hidden="true" className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-slate-900">{site.siteName}</span>
                            <StatusPill status={site.status} />
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">
                            {site.suburb} {site.state} {site.postcode}
                          </span>
                          <span className="mt-2 flex gap-3 text-xs text-slate-500">
                            <span>{count} {count === 1 ? "shift" : "shifts"}</span>
                            <span>{people > 0 ? `${people} ${people === 1 ? "cleaner" : "cleaners"}` : "No cleaner"}</span>
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {selected === null ? null : (
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-semibold text-slate-900">{selected.siteName}</h2>
                    <StatusPill status={selected.status} />
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin aria-hidden="true" className="size-4" />
                      {selected.addressLine1}, {selected.suburb} {selected.state} {selected.postcode}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                      Code: {selected.siteCode}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <UpdateSite
                    sessionId={sessionId}
                    membershipId={membershipId}
                    site={selected}
                    onSaved={(details) => {
                      setSites((current) =>
                        current === null
                          ? current
                          : current.map((item) => (item.id === selected.id ? { ...item, ...details } : item)),
                      );
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="More site actions"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((open) => !open)}
                  >
                    ···
                  </Button>
                </div>
              </div>
              {moreOpen && selected.status !== "INACTIVE" ? (
                <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                  <DeactivateSite
                    sessionId={sessionId}
                    membershipId={membershipId}
                    siteId={selected.id}
                    siteName={selected.siteName}
                    onDeactivated={() => {
                      setSites((current) =>
                        current === null
                          ? current
                          : current.map((item) => (item.id === selected.id ? { ...item, status: "INACTIVE" } : item)),
                      );
                      setMoreOpen(false);
                    }}
                  />
                </div>
              ) : null}
              {moreOpen && selected.status === "INACTIVE" ? (
                <p className="text-sm text-slate-500">This site is inactive. Shifts and QR codes stay as they were.</p>
              ) : null}
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Site sections">
                {TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${tab === item.id ? tabAccent : "text-slate-600 hover:bg-slate-100"}`}
                    onClick={() => setTab(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {tab === "overview" ? (
                <div className="flex flex-col gap-4">
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <Stat icon={CalendarClock} label={`${openShifts.length} ${openShifts.length === 1 ? "Shift" : "Shifts"}`} detail="On this site" tint={supervisorView ? "text-emerald-600 bg-emerald-50" : "text-sky-600 bg-sky-50"} />
                    <Stat icon={Users} label={`${cleanerNames.length} ${cleanerNames.length === 1 ? "Cleaner" : "Cleaners"}`} detail="Assigned now" tint={supervisorView ? "text-emerald-600 bg-emerald-50" : "text-sky-600 bg-sky-50"} />
                    <Stat icon={Clock} label={durationLabel} detail={durations.length === 1 ? "Per shift" : "Shift length"} tint={supervisorView ? "text-emerald-600 bg-emerald-50" : "text-sky-600 bg-sky-50"} />
                    <button type="button" className="rounded-2xl border border-slate-200 p-4 text-left hover:bg-slate-50" onClick={() => setTab("qr")}>
                      <span className={`inline-flex size-9 items-center justify-center rounded-lg ${supervisorView ? "bg-emerald-50 text-emerald-600" : "bg-sky-50 text-sky-600"}`}>
                        <QrCode aria-hidden="true" className="size-5" />
                      </span>
                      <span className="mt-3 block text-sm font-semibold text-slate-900">Site QR code</span>
                      <span className="mt-1 block text-xs text-slate-500">{qrRegistered ? "Active" : "Not created"}</span>
                    </button>
                  </div>
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <h3 className="text-sm font-semibold text-slate-900">Site details</h3>
                      <dl className="mt-3 flex flex-col gap-2 text-sm text-slate-600">
                        <div className="flex justify-between gap-3"><dt>Supervisor</dt><dd className="text-right text-slate-900">{selected.supervisorName || "No supervisor"}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Client</dt><dd className="text-right text-slate-900">{selected.clientName || "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Contact</dt><dd className="text-right text-slate-900">{selected.siteContactName || "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Phone</dt><dd className="text-right text-slate-900">{selected.phone || "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Time zone</dt><dd className="text-right text-slate-900">{selected.timezone}</dd></div>
                      </dl>
                      {role === "Owner" && supervisors !== null && supervisors.length > 0 ? (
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
                      {role === "Owner" && supervisors !== null && supervisors.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">No active supervisors are in this business.</p>
                      ) : null}
                      {supervisorView ? (
                        <p className="mt-3 text-sm text-slate-500">Only the owner can change the supervisor for this site.</p>
                      ) : null}
                    </div>
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">Shifts</h3>
                        <button type="button" className="text-sm font-medium text-sky-700" onClick={() => setTab("shifts")}>Add shift</button>
                      </div>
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
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <QuickAction label="Add shift" detail="Create a schedule" onClick={() => setTab("shifts")} />
                    <QuickAction label="Assign cleaner" detail="Put someone on a shift" onClick={() => setTab("assignments")} />
                    <QuickAction label="Invite cleaner" detail="Send a join link" onClick={() => setTab("cleaners")} />
                    <QuickAction label="Print QR code" detail={qrRegistered ? "Open the code" : "Create a code first"} onClick={() => setTab("qr")} />
                  </div>
                </div>
              ) : null}
              {tab === "shifts" ? (
                <div className="flex flex-col gap-3">
                  {selected.status === "INACTIVE" ? (
                    <p className="text-sm text-slate-500">Inactive sites cannot take a new shift.</p>
                  ) : (
                    <CreateShift
                      sessionId={sessionId}
                      membershipId={membershipId}
                      siteId={selected.id}
                      siteName={selected.siteName}
                      cleaners={cleaners ?? []}
                      showCreated={false}
                      onCreated={reloadShifts}
                    />
                  )}
                  <ShiftTable
                    shifts={selectedShifts}
                    sessionId={sessionId}
                    membershipId={membershipId}
                    siteName={selected.siteName}
                    cleaners={cleaners ?? []}
                    onChanged={reloadShifts}
                  />
                </div>
              ) : null}
              {tab === "assignments" ? (
                <AssignmentList
                  shifts={selectedShifts}
                  sessionId={sessionId}
                  membershipId={membershipId}
                  cleaners={cleaners ?? []}
                  onChanged={reloadShifts}
                />
              ) : null}
              {tab === "qr" ? (
                selected.status === "INACTIVE" ? (
                  <p className="text-sm text-slate-500">QR codes stay with the site, and a new code is not issued while it is inactive.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    <RegisterSiteQr
                      sessionId={sessionId}
                      membershipId={membershipId}
                      siteId={selected.id}
                      siteName={selected.siteName}
                      registered={qrRegistered}
                      currentToken={qrToken}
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
              {tab === "cleaners" ? (
                <div className="flex flex-col gap-4">
                  {cleanerNames.length === 0 ? (
                    <p className="text-sm text-slate-500">No cleaner is assigned to an open shift on this site.</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {cleanerNames.map((name) => (
                        <li key={name} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900">{name}</li>
                      ))}
                    </ul>
                  )}
                  {(cleaners ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">No active cleaners are in this business yet.</p>
                  ) : null}
                  <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={disabled} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function StatusPill({ status }: { status: SiteStatus }) {
  const tone = status === "ACTIVE"
    ? "bg-emerald-50 text-emerald-700"
    : status === "DRAFT"
      ? "bg-amber-50 text-amber-700"
      : "bg-slate-100 text-slate-600";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{STATUS_LABELS[status]}</span>;
}

function Stat({
  icon: Icon,
  label,
  detail,
  tint,
}: {
  icon: typeof CalendarClock;
  label: string;
  detail: string;
  tint: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <span className={`inline-flex size-9 items-center justify-center rounded-lg ${tint}`}>
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-900">{label}</p>
      <p className="text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function QuickAction({ label, detail, onClick }: { label: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" className="rounded-2xl border border-slate-200 px-3 py-3 text-left hover:bg-slate-50" onClick={onClick}>
      <span className="block text-sm font-semibold text-slate-900">{label}</span>
      <span className="block text-xs text-slate-500">{detail}</span>
    </button>
  );
}

function ShiftTable({
  shifts,
  sessionId,
  membershipId,
  siteName,
  cleaners,
  onChanged,
}: {
  shifts: SiteShift[];
  sessionId: string;
  membershipId: string;
  siteName: string;
  cleaners: CleanerChoice[];
  onChanged: () => void;
}) {
  if (shifts.length === 0) {
    return <p className="text-sm text-slate-500">No shifts are saved for this site.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="py-2 pr-3 font-medium">Shift</th>
            <th className="py-2 pr-3 font-medium">Days</th>
            <th className="py-2 pr-3 font-medium">Start</th>
            <th className="py-2 pr-3 font-medium">Duration</th>
            <th className="py-2 pr-3 font-medium">Period</th>
            <th className="py-2 pr-3 font-medium">Cleaner</th>
            <th className="py-2 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {shifts.map((shift) => {
            const names = shift.assignments
              .filter((assignment) => assignment.assignmentStatus !== "ENDED")
              .map((assignment) => assignment.cleanerName);
            return (
              <tr key={shift.id} className="border-t border-slate-100 align-top">
                <td className="py-3 pr-3 font-medium text-slate-900">
                  {shift.shiftName}
                  {shift.status === "CANCELLED" ? <span className="mt-1 block text-xs font-normal text-slate-500">Cancelled</span> : null}
                </td>
                <td className="py-3 pr-3 text-slate-600">{shift.days.map((day) => DAY_SHORT[day]).join(", ") || "—"}</td>
                <td className="py-3 pr-3 text-slate-600">{shift.plannedStartTime ?? "—"}</td>
                <td className="py-3 pr-3 text-slate-600">{shift.expectedDurationMinutes} min</td>
                <td className="py-3 pr-3 text-slate-600">{shift.effectiveFrom}{shift.effectiveTo === null ? "" : ` – ${shift.effectiveTo}`}</td>
                <td className="py-3 pr-3 text-slate-600">{names.length > 0 ? names.join(", ") : "Unassigned"}</td>
                <td className="py-3">
                  {shift.status === "CANCELLED" || shift.plannedStartTime === null ? null : (
                    <div className="flex flex-col gap-2">
                      <UpdateShift
                        sessionId={sessionId}
                        membershipId={membershipId}
                        siteName={siteName}
                        shift={{
                          id: shift.id,
                          shiftName: shift.shiftName,
                          days: shift.days,
                          plannedStartTime: shift.plannedStartTime,
                          expectedDurationMinutes: shift.expectedDurationMinutes,
                          effectiveFrom: shift.effectiveFrom,
                          effectiveTo: shift.effectiveTo,
                        }}
                        onUpdated={onChanged}
                      />
                      <CancelShift
                        sessionId={sessionId}
                        membershipId={membershipId}
                        scheduleId={shift.id}
                        shiftName={shift.shiftName}
                        onCancelled={onChanged}
                      />
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {cleaners.length > 0 ? <p className="mt-2 text-xs text-slate-500">Assign a cleaner from the Assignments tab.</p> : null}
    </div>
  );
}

function AssignmentList({
  shifts,
  sessionId,
  membershipId,
  cleaners,
  onChanged,
}: {
  shifts: SiteShift[];
  sessionId: string;
  membershipId: string;
  cleaners: CleanerChoice[];
  onChanged: () => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = shifts.filter((shift) => {
    if (needle === "") return true;
    const cleanersOnShift = shift.assignments
      .map((assignment) => `${assignment.cleanerName} ${assignment.cleanerEmail}`)
      .join(" ");
    return `${shift.shiftName} ${cleanersOnShift}`.toLowerCase().includes(needle);
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
        <Input
          aria-label="Search shifts or cleaner email"
          className="pl-9"
          placeholder="Search shifts (e.g. Morning, sa health) or cleaner email (e.g. cleaner@example.com)"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-slate-500">No shifts match that search.</p>
      ) : (
        visible.map((shift) => (
          <AssignmentCard
            key={`${shift.id}:${shift.status}:${shift.assignments
              .filter((assignment) => assignment.assignmentStatus !== "ENDED")
              .map((assignment) => `${assignment.id}:${assignment.cleanerUserId}:${assignment.startDate}:${assignment.endDate ?? ""}`)
              .join("|")}`}
            shift={shift}
            sessionId={sessionId}
            membershipId={membershipId}
            cleaners={cleaners}
            onChanged={onChanged}
          />
        ))
      )}
    </div>
  );
}

function AssignmentCard({
  shift,
  sessionId,
  membershipId,
  cleaners,
  onChanged,
}: {
  shift: SiteShift;
  sessionId: string;
  membershipId: string;
  cleaners: CleanerChoice[];
  onChanged: () => void;
}) {
  const openAssignments = shift.assignments.filter((assignment) => assignment.assignmentStatus !== "ENDED");
  const current = openAssignments[0] ?? null;
  const [choice, setChoice] = useState(current?.cleanerUserId ?? "");
  const [startDate, setStartDate] = useState(current?.startDate ?? "");
  const [endDate, setEndDate] = useState(current?.endDate ?? "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState<"assign" | "end" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const submitting = busy !== null;
  const differentCleaner = choice !== "" && choice !== (current?.cleanerUserId ?? "");
  const canAssign = differentCleaner && shift.status !== "CANCELLED" && !submitting;
  const currentLabel = current === null ? "None" : current.cleanerEmail || current.cleanerName;
  const days = shift.days.map((day) => DAY_SHORT[day]).join(", ");

  async function assign() {
    if (!canAssign) return;
    if (startDate === "") {
      setError("Choose a start date. The end date must be on or after the start date.");
      return;
    }
    setBusy("assign");
    setError(null);
    setNote(null);
    for (const assignment of openAssignments) {
      const ended = await requestEndAssignment(sessionId, membershipId, assignment.id);
      if (!ended.ok) {
        setBusy(null);
        setError(ended.error);
        onChanged();
        return;
      }
    }
    const assigned = await requestAssignCleaner(sessionId, membershipId, shift.id, choice, startDate, endDate);
    setBusy(null);
    if (!assigned.ok) {
      setError(assigned.error);
      onChanged();
      return;
    }
    setNote("The cleaner was assigned.");
    onChanged();
  }

  async function endCurrent() {
    if (current === null || submitting) return;
    setBusy("end");
    setError(null);
    for (const assignment of openAssignments) {
      const ended = await requestEndAssignment(sessionId, membershipId, assignment.id);
      if (!ended.ok) {
        setBusy(null);
        setMenuOpen(false);
        setError(ended.error);
        onChanged();
        return;
      }
    }
    setBusy(null);
    setMenuOpen(false);
    onChanged();
  }

  async function cancelShift() {
    if (submitting || shift.status === "CANCELLED") return;
    setBusy("cancel");
    setError(null);
    const cancelled = await requestCancelShift(sessionId, membershipId, shift.id);
    setBusy(null);
    setMenuOpen(false);
    if (!cancelled.ok) {
      setError(cancelled.error);
      return;
    }
    onChanged();
  }

  return (
    <article className={`rounded-2xl border p-4 ${current === null ? "border-slate-200" : "border-emerald-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">Assign to {shift.shiftName}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${current === null ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"}`}>
              {shift.status === "CANCELLED" ? "Cancelled" : current === null ? "Not assigned" : "Assigned"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Current cleaner: {currentLabel}</p>
        </div>
        <div className="flex items-start gap-3">
          <p className="text-right text-xs text-slate-500">
            {shift.shiftName} shift · {days || "—"} · {shift.plannedStartTime ?? "—"} · {shift.expectedDurationMinutes} minutes
          </p>
          <div className="relative">
            <Button type="button" variant="outline" aria-label={`More actions for ${shift.shiftName}`} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
              ···
            </Button>
            {menuOpen ? (
              <div className="absolute right-0 z-10 mt-1 flex w-44 flex-col rounded-xl border border-slate-200 bg-white p-1 shadow-md">
                <button
                  type="button"
                  className="rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:text-slate-400"
                  disabled={current === null || submitting}
                  onClick={() => void endCurrent()}
                >
                  End assignment
                </button>
                <button
                  type="button"
                  className="rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:text-slate-400"
                  disabled={shift.status === "CANCELLED" || submitting}
                  onClick={() => void cancelShift()}
                >
                  Cancel shift
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {shift.status === "CANCELLED" ? (
        <p className="mt-3 text-sm text-slate-500">This shift is cancelled.</p>
      ) : (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void assign();
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Choose a cleaner
            <select
              aria-label={`Cleaner for ${shift.shiftName}`}
              className="h-11 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900"
              value={choice}
              disabled={submitting || cleaners.length === 0}
              onChange={(event) => {
                setChoice(event.target.value);
                setError(null);
                setNote(null);
              }}
            >
              <option value="">Choose a cleaner</option>
              {cleaners.map((cleaner) => (
                <option key={cleaner.userId} value={cleaner.userId}>
                  {cleaner.email ?? cleaner.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
              From date
              <Input
                aria-label={`Assignment start for ${shift.shiftName}`}
                type="date"
                value={startDate}
                disabled={submitting}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
              To date
              <Input
                aria-label={`Assignment end for ${shift.shiftName}`}
                type="date"
                value={endDate}
                disabled={submitting}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </label>
          </div>
          {error !== null ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          {note !== null ? <p role="status" className="text-sm text-emerald-700">{note}</p> : null}
          {cleaners.length === 0 ? <p className="text-sm text-slate-500">Invite a cleaner before assigning this shift.</p> : null}
          <Button type="submit" variant={canAssign ? "default" : "outline"} className="w-full" disabled={!canAssign}>
            {busy === "assign" ? "Assigning cleaner…" : "Assign cleaner"}
          </Button>
        </form>
      )}
    </article>
  );
}

type ActionResult = { ok: true } | { ok: false; error: string };

async function requestEndAssignment(sessionId: string, membershipId: string, assignmentId: string): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assignments/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, assignmentId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "ended") return { ok: true };
    if (payload.error === "ended") return { ok: false, error: "This assignment has already ended." };
    if (payload.error === "assignment") return { ok: false, error: "That assignment cannot be ended." };
    if (payload.error === "session") return { ok: false, error: "This session cannot end an assignment. Sign in again." };
    return { ok: false, error: "The assignment could not be ended. Try again." };
  } catch {
    return { ok: false, error: "The assignment could not be ended. Try again." };
  }
}

async function requestCancelShift(sessionId: string, membershipId: string, scheduleId: string): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, scheduleId }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "cancelled") return { ok: true };
    if (payload.error === "cancelled") return { ok: false, error: "This shift is already cancelled." };
    if (payload.error === "schedule") return { ok: false, error: "That shift cannot be cancelled." };
    if (payload.error === "session") return { ok: false, error: "This session cannot cancel a shift. Sign in again." };
    return { ok: false, error: "The shift could not be cancelled. Try again." };
  } catch {
    return { ok: false, error: "The shift could not be cancelled. Try again." };
  }
}

async function requestAssignCleaner(
  sessionId: string,
  membershipId: string,
  scheduleId: string,
  cleanerUserId: string,
  startDate: string,
  endDate: string,
): Promise<ActionResult> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/sites/shifts/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        membershipId,
        scheduleId,
        cleanerUserId,
        startDate,
        endDate: endDate === "" ? null : endDate,
      }),
    });
    const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
    if (payload.outcome === "assigned") return { ok: true };
    if (payload.error === "assigned") return { ok: false, error: "That cleaner is already assigned to this shift." };
    if (payload.error === "cancelled") return { ok: false, error: "This shift is cancelled." };
    if (payload.error === "cleaner") return { ok: false, error: "Choose an active cleaner in this business." };
    if (payload.error === "details") return { ok: false, error: "Choose a start date. The end date must be on or after the start date." };
    if (payload.error === "schedule") return { ok: false, error: "That shift cannot take a cleaner." };
    if (payload.error === "session") return { ok: false, error: "This session cannot assign a cleaner. Sign in again." };
    return { ok: false, error: "The cleaner could not be assigned. Try again." };
  } catch {
    return { ok: false, error: "The cleaner could not be assigned. Try again." };
  }
}

async function requestSites(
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

async function requestShifts(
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
