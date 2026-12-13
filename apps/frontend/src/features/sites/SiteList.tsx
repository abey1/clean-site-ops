import { useEffect, useState } from "react";
import { AlertCircle, MapPin } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";

type StaffRole = "Owner" | "Supervisor" | "Receptionist" | "Cleaner";
type SiteStatus = "DRAFT" | "ACTIVE" | "INACTIVE";

type Site = {
  id: string;
  siteCode: string;
  siteName: string;
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  timezone: string;
  status: SiteStatus;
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
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, refreshKey]);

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
  const addressLine2 = record["addressLine2"];
  if (addressLine2 !== null && typeof addressLine2 !== "string") return null;
  return {
    id: record["id"],
    siteCode: record["siteCode"],
    siteName: record["siteName"],
    addressLine1: record["addressLine1"],
    addressLine2,
    suburb: record["suburb"],
    state: record["state"],
    postcode: record["postcode"],
    country: record["country"],
    timezone: record["timezone"],
    status,
  };
}
