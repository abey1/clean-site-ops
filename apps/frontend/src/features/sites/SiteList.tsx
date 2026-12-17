import { useEffect, useState } from "react";
import { AlertCircle, MapPin } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";
import { AssignSupervisor, type SupervisorChoice } from "./AssignSupervisor";
import { type CleanerChoice } from "./AssignCleaner";
import { CreateShift } from "./CreateShift";
import { RegisterSiteQr } from "./RegisterSiteQr";
import { ReplaceSiteQr } from "./ReplaceSiteQr";
import { DeactivateSite } from "./DeactivateSite";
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

export function SiteList({
  sessionId,
  membershipId,
  role,
  refreshKey = 0,
}: {
  sessionId: string;
  membershipId: string;
  role: StaffRole;
  refreshKey?: number;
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
    } else {
      setCleaners(null);
      setCleanerListError(false);
      setActiveQrLabels(null);
      setQrListError(false);
      setPendingReplacements(null);
      setReplacementListError(false);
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
  }, [sessionId, membershipId, refreshKey, role]);

  const errorMessage = error === null ? null : LIST_ERRORS[error];

  return (
    <section className="flex flex-col gap-2" aria-busy={sites === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <MapPin aria-hidden="true" className="size-4 shrink-0" />
        <span>Sites</span>
      </p>
      {sites === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading sites…
        </p>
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
      {role === "Owner" && supervisors !== null && supervisors.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active supervisors are in this business.</p>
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
      {(role === "Owner" || role === "Supervisor") && cleaners !== null && cleaners.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active cleaners are in this business.</p>
      ) : null}
      {sites !== null && sites.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {role === "Supervisor"
            ? "No sites are assigned to you."
            : "No sites are in this business."}
        </p>
      ) : null}
      {sites !== null && sites.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {sites.map((site) => (
            <li
              key={site.id}
              className="flex flex-col gap-0.5 rounded-xl border border-border bg-surface-subtle px-4 py-3"
            >
              <span className="text-sm font-medium text-foreground">
                {site.siteName}
                <span className="font-normal text-muted-foreground">
                  {" "}
                  · {site.siteCode} · {STATUS_LABELS[site.status]}
                </span>
              </span>
              <span className="text-sm text-muted-foreground">{site.addressLine1}</span>
              {site.addressLine2 !== null && site.addressLine2 !== "" ? (
                <span className="text-sm text-muted-foreground">{site.addressLine2}</span>
              ) : null}
              <span className="text-sm text-muted-foreground">
                {site.suburb} {site.state} {site.postcode}, {site.country}
              </span>
              <span className="text-sm text-muted-foreground">{site.timezone}</span>
              <span className="text-sm text-muted-foreground">
                {site.supervisorName !== null && site.supervisorName !== ""
                  ? `Supervisor · ${site.supervisorName}`
                  : "No supervisor"}
              </span>
              {site.clientName !== null && site.clientName !== "" ? (
                <span className="text-sm text-muted-foreground">Client · {site.clientName}</span>
              ) : null}
              {site.siteContactName !== null && site.siteContactName !== "" ? (
                <span className="text-sm text-muted-foreground">Contact · {site.siteContactName}</span>
              ) : null}
              {site.siteContactEmail !== null && site.siteContactEmail !== "" ? (
                <span className="text-sm text-muted-foreground">{site.siteContactEmail}</span>
              ) : null}
              {site.phone !== null && site.phone !== "" ? (
                <span className="text-sm text-muted-foreground">{site.phone}</span>
              ) : null}
              {site.accessInstructions !== null && site.accessInstructions !== "" ? (
                <span className="text-sm text-muted-foreground">{site.accessInstructions}</span>
              ) : null}
              {site.status !== "INACTIVE" && (role === "Owner" || role === "Supervisor") ? (
                <RegisterSiteQr
                  sessionId={sessionId}
                  membershipId={membershipId}
                  siteId={site.id}
                  siteName={site.siteName}
                  registered={(activeQrLabels ?? []).some((item) => item.siteId === site.id)}
                  currentToken={activeQrLabels?.find((item) => item.siteId === site.id)?.token ?? null}
                  onRegistered={(nextToken) => {
                    setActiveQrLabels((current) => {
                      const rows = current ?? [];
                      const existing = rows.find((item) => item.siteId === site.id);
                      const token = nextToken ?? existing?.token ?? null;
                      return existing !== undefined
                        ? rows.map((item) => (item.siteId === site.id ? { ...item, token } : item))
                        : [...rows, { siteId: site.id, token }];
                    });
                  }}
                />
              ) : null}
              {site.status !== "INACTIVE" && (role === "Owner" || role === "Supervisor") ? (
                <ReplaceSiteQr
                  sessionId={sessionId}
                  membershipId={membershipId}
                  siteId={site.id}
                  siteName={site.siteName}
                  registered={(activeQrLabels ?? []).some((item) => item.siteId === site.id)}
                  pending={pendingReplacements?.find((item) => item.siteId === site.id) ?? null}
                  onStarted={(replacement) => {
                    setPendingReplacements((current) => [
                      ...(current ?? []).filter((item) => item.siteId !== site.id),
                      { id: replacement.id, siteId: site.id, labelNumber: replacement.labelNumber, token: replacement.token },
                    ]);
                  }}
                  onFinished={(promotedToken) => {
                    setPendingReplacements((current) =>
                      (current ?? []).filter((item) => item.siteId !== site.id),
                    );
                    if (promotedToken !== undefined) {
                      setActiveQrLabels((current) => {
                        const rows = current ?? [];
                        return rows.some((item) => item.siteId === site.id)
                          ? rows.map((item) => (item.siteId === site.id ? { ...item, token: promotedToken } : item))
                          : [...rows, { siteId: site.id, token: promotedToken }];
                      });
                    }
                  }}
                />
              ) : null}
              {site.status !== "INACTIVE" && (role === "Owner" || role === "Supervisor") ? (
                <CreateShift
                  sessionId={sessionId}
                  membershipId={membershipId}
                  siteId={site.id}
                  siteName={site.siteName}
                  cleaners={cleaners ?? []}
                />
              ) : null}
              {role === "Owner" && supervisors !== null && supervisors.length > 0 ? (
                <AssignSupervisor
                  sessionId={sessionId}
                  membershipId={membershipId}
                  siteId={site.id}
                  siteName={site.siteName}
                  supervisorName={site.supervisorName}
                  supervisors={supervisors}
                  onAssigned={(supervisorName) => {
                    setSites((current) =>
                      current === null
                        ? current
                        : current.map((item) =>
                            item.id === site.id ? { ...item, supervisorName } : item,
                          ),
                    );
                  }}
                />
              ) : null}
              <UpdateSite
                sessionId={sessionId}
                membershipId={membershipId}
                site={site}
                onSaved={(details) => {
                  setSites((current) =>
                    current === null
                      ? current
                      : current.map((item) => (item.id === site.id ? { ...item, ...details } : item)),
                  );
                }}
              />
              {site.status === "INACTIVE" ? null : (
                <DeactivateSite
                  sessionId={sessionId}
                  membershipId={membershipId}
                  siteId={site.id}
                  siteName={site.siteName}
                  onDeactivated={() => {
                    setSites((current) =>
                      current === null
                        ? current
                        : current.map((item) =>
                            item.id === site.id ? { ...item, status: "INACTIVE" } : item,
                          ),
                    );
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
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
        cleaners.push({ userId: record["userId"], name: record["name"] });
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
