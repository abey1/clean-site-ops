import { useEffect, useState } from "react";
import { AlertCircle, ClipboardList, FileWarning, MapPin, Package } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { shell } from "../../shell";

type DashboardSite = {
  siteId: string;
  siteName: string;
  checkedIn: number;
  supplyOpen: number;
  faultsOpen: number;
  inspectionIssues: number;
  publicReportsOpen: number;
};

export function RoleHome({
  sessionId,
  membershipId,
  audience,
}: {
  sessionId: string;
  membershipId: string;
  audience: "owner" | "supervisor";
}) {
  const [sites, setSites] = useState<DashboardSite[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestDashboard(sessionId, membershipId, audience).then((result) => {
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
  }, [sessionId, membershipId, audience]);

  if (error !== null) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertCircle aria-hidden="true" />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (sites === null) {
    return <p className="text-sm text-slate-500">Loading the dashboard…</p>;
  }

  const supplies = sites.reduce((total, site) => total + site.supplyOpen, 0);
  const inspections = sites.reduce((total, site) => total + site.inspectionIssues, 0);
  const reports = sites.reduce((total, site) => total + site.publicReportsOpen, 0);
  const cards = [
    { label: audience === "supervisor" ? "My sites" : "Sites", value: sites.length, icon: MapPin, tint: "bg-sky-50 text-sky-600" },
    { label: "Supply requests", value: supplies, icon: Package, tint: "bg-violet-50 text-violet-600" },
    { label: "Inspections", value: inspections, icon: ClipboardList, tint: "bg-emerald-50 text-emerald-600" },
    { label: "Cleaning reports", value: reports, icon: FileWarning, tint: "bg-amber-50 text-amber-600" },
  ];
  const pending = sites.flatMap((site) => {
    const lines: string[] = [];
    if (site.supplyOpen > 0) lines.push(`${site.siteName}: ${site.supplyOpen} supply ${site.supplyOpen === 1 ? "request" : "requests"} open`);
    if (site.faultsOpen > 0) lines.push(`${site.siteName}: ${site.faultsOpen} equipment ${site.faultsOpen === 1 ? "fault" : "faults"} open`);
    if (site.inspectionIssues > 0) lines.push(`${site.siteName}: ${site.inspectionIssues} inspection ${site.inspectionIssues === 1 ? "issue" : "issues"}`);
    if (site.publicReportsOpen > 0) lines.push(`${site.siteName}: ${site.publicReportsOpen} public ${site.publicReportsOpen === 1 ? "report" : "reports"} open`);
    return lines;
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <article key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className={`inline-flex size-10 items-center justify-center rounded-xl ${card.tint}`}>
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <p className="mt-3 text-2xl font-semibold text-slate-900">{card.value}</p>
              <p className="text-sm text-slate-500">{card.label}</p>
            </article>
          );
        })}
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Pending actions</h2>
        {pending.length === 0 ? (
          <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">All systems operational. Your business is running smoothly.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {pending.map((line) => (
              <li key={line} className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{line}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

async function requestDashboard(
  sessionId: string,
  membershipId: string,
  audience: "owner" | "supervisor",
): Promise<{ sites: DashboardSite[] } | { error: string }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}${audience === "supervisor" ? "/dashboard/sites" : "/dashboard"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "The dashboard could not be loaded. Try again." };
  }
  let payload: { outcome?: unknown; sites?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "The dashboard could not be loaded. Try again." };
  }
  if (payload.outcome === "listed" && Array.isArray(payload.sites)) {
    const sites = payload.sites.flatMap((site) => {
      if (typeof site !== "object" || site === null) return [];
      const row = site as Record<string, unknown>;
      if (typeof row.siteId !== "string" || typeof row.siteName !== "string") return [];
      return [{
        siteId: row.siteId,
        siteName: row.siteName,
        checkedIn: typeof row.checkedIn === "number" ? row.checkedIn : 0,
        supplyOpen: typeof row.supplyOpen === "number" ? row.supplyOpen : 0,
        faultsOpen: typeof row.faultsOpen === "number" ? row.faultsOpen : 0,
        inspectionIssues: typeof row.inspectionIssues === "number" ? row.inspectionIssues : 0,
        publicReportsOpen: typeof row.publicReportsOpen === "number" ? row.publicReportsOpen : 0,
      }];
    });
    return { sites };
  }
  if (payload.error === "session") return { error: "This session cannot show the dashboard. Sign in again." };
  return { error: "The dashboard could not be loaded. Try again." };
}
