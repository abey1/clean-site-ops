import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Package, Search } from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type ApprovedLine = {
  itemName: string;
  unitOfMeasure: string;
  requestedQuantity: string;
  approvedQuantity: string | null;
  lineNotes: string | null;
};

type ApprovedRequest = {
  id: string;
  siteName: string;
  siteCode: string;
  requestedByName: string;
  approvedByName: string;
  submittedAt: string;
  approvedAt: string;
  status: "APPROVED";
  decisionNotes: string | null;
  lines: ApprovedLine[];
};

const PAGE_SIZE = 20;

export function ApprovedSupplyRequests({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [requests, setRequests] = useState<ApprovedRequest[] | null>(null);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState("");
  const [site, setSite] = useState("all");
  const [item, setItem] = useState("all");
  const [approvedFrom, setApprovedFrom] = useState("");
  const [approvedTo, setApprovedTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "site">("newest");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("request"));
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1280px)").matches);
  const [reloadKey, setReloadKey] = useState(0);
  const [optionRequests, setOptionRequests] = useState<ApprovedRequest[]>([]);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const apply = () => setWide(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("request")) return;
    url.searchParams.delete("request");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setRequests(null);
    setError(false);
    void loadApproved(sessionId, membershipId, {
      search,
      siteName: site === "all" ? "" : site,
      itemName: item === "all" ? "" : item,
      approvedFrom: startOfDay(approvedFrom),
      approvedTo: endOfDay(approvedTo),
      sort,
      limit,
    }).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(true);
        setRequests(null);
        return;
      }
      setRequests(result.requests);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, search, site, item, approvedFrom, approvedTo, sort, limit, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    void loadApproved(sessionId, membershipId, {
      search: "",
      siteName: "",
      itemName: "",
      approvedFrom: "",
      approvedTo: "",
      sort: "newest",
      limit: 100,
    }).then((result) => {
      if (!cancelled && !("error" in result)) setOptionRequests(result.requests);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, reloadKey]);

  const sites = useMemo(() => unique(optionRequests.map((request) => request.siteName)), [optionRequests]);
  const items = useMemo(() => unique(optionRequests.flatMap((request) => request.lines.map((line) => line.itemName))), [optionRequests]);
  const selected = requests?.find((request) => request.id === selectedId) ?? null;
  const canShowMore = requests !== null && requests.length >= limit && limit < 100;

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div>
          <Label htmlFor="approved-search">Search approved requests</Label>
          <div className="relative mt-1">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
            <Input id="approved-search" className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(PAGE_SIZE); }} />
          </div>
        </div>
        <div>
          <Label htmlFor="approved-site">Site</Label>
          <select id="approved-site" className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={site} onChange={(event) => { setSite(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="all">All sites</option>
            {sites.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="approved-item">Supply item</Label>
          <select id="approved-item" className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={item} onChange={(event) => { setItem(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="all">All items</option>
            {items.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="approved-from">Approved from</Label>
          <Input id="approved-from" className="mt-1" type="date" value={approvedFrom} onChange={(event) => { setApprovedFrom(event.target.value); setLimit(PAGE_SIZE); }} />
        </div>
        <div>
          <Label htmlFor="approved-to">Approved to</Label>
          <Input id="approved-to" className="mt-1" type="date" value={approvedTo} onChange={(event) => { setApprovedTo(event.target.value); setLimit(PAGE_SIZE); }} />
        </div>
        <div>
          <Label htmlFor="approved-sort">Sort</Label>
          <select id="approved-sort" className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={sort} onChange={(event) => { setSort(event.target.value as "newest" | "oldest" | "site"); setLimit(PAGE_SIZE); }}>
            <option value="newest">Newest approval</option>
            <option value="oldest">Oldest approval</option>
            <option value="site">Site name</option>
          </select>
        </div>
      </div>
      {error ? <AnnouncementBanner variant="error" title="Approved requests could not be loaded" description="Try again in a moment." action={{ label: "Try again", onClick: () => setReloadKey((value) => value + 1) }} /> : null}
      {requests === null && !error ? <p role="status">Loading approved requests…</p> : null}
      {requests !== null && requests.length === 0 ? <p role="status" className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white px-4 py-5 text-sm text-[#64748B]">No approved supply requests yet.</p> : null}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        {requests !== null && (selected === null || wide) ? (
          <ul className="flex min-w-0 flex-col gap-2">
            {requests.map((request) => (
              <li key={request.id}>
                <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none" onClick={() => setSelectedId(request.id)}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#009E60]"><Package aria-hidden="true" className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#0F172A]">{request.siteName}</span>
                    <span className="block truncate text-xs text-[#64748B]">{request.lines.map((line) => line.itemName).join(", ")}</span>
                    <span className="block text-xs text-[#64748B]">{request.lines.length} {request.lines.length === 1 ? "item" : "items"} · Approved {formatWhen(request.approvedAt)}</span>
                  </span>
                  <span className="rounded-full bg-[#D1FAE5] px-2 py-0.5 text-[11px] font-medium text-[#047857]">Approved</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#64748B]" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {selected !== null ? (
          <article className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <button type="button" className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#047857] xl:hidden" onClick={() => setSelectedId(null)}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to requests
            </button>
            <h2 className="text-lg font-semibold text-[#0F172A]">{selected.siteName}</h2>
            <p className="text-sm text-[#64748B]">{selected.siteCode}</p>
            <dl className="mt-3 grid gap-2 text-sm text-[#334155] sm:grid-cols-2">
              <div><dt className="text-[#64748B]">Requested by</dt><dd>{selected.requestedByName}</dd></div>
              <div><dt className="text-[#64748B]">Approved by</dt><dd>{selected.approvedByName || "Not recorded"}</dd></div>
              <div><dt className="text-[#64748B]">Submitted</dt><dd>{formatWhen(selected.submittedAt)}</dd></div>
              <div><dt className="text-[#64748B]">Approved</dt><dd>{formatWhen(selected.approvedAt)}</dd></div>
              <div><dt className="text-[#64748B]">Status</dt><dd>Approved</dd></div>
            </dl>
            {selected.decisionNotes ? <p className="mt-3 text-sm text-[#334155]">Notes: {selected.decisionNotes}</p> : null}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead className="text-[#64748B]">
                  <tr>
                    <th className="py-2 font-medium">Supply item</th>
                    <th className="py-2 text-right font-medium">Requested</th>
                    <th className="py-2 text-right font-medium">Approved</th>
                    <th className="py-2 font-medium">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.lines.map((line) => (
                    <tr key={`${selected.id}-${line.itemName}`} className="border-t border-[#E2E8F0]">
                      <td className="py-2">
                        {line.itemName}
                        {line.lineNotes ? <span className="block text-xs text-[#64748B]">{line.lineNotes}</span> : null}
                      </td>
                      <td className="py-2 text-right">{line.requestedQuantity}</td>
                      <td className="py-2 text-right">{line.approvedQuantity ?? "—"}</td>
                      <td className="py-2">{line.unitOfMeasure}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        ) : null}
      </div>
      {canShowMore ? (
        <Button type="button" variant="outline" onClick={() => setLimit((value) => Math.min(value + PAGE_SIZE, 100))}>
          Show more approved requests
        </Button>
      ) : null}
    </section>
  );
}

function unique(values: string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function formatWhen(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function startOfDay(value: string): string {
  if (value === "") return "";
  return new Date(`${value}T00:00:00`).toISOString();
}

function endOfDay(value: string): string {
  if (value === "") return "";
  return new Date(`${value}T23:59:59.999`).toISOString();
}

async function loadApproved(
  sessionId: string,
  membershipId: string,
  filters: {
    search: string;
    siteName: string;
    itemName: string;
    approvedFrom: string;
    approvedTo: string;
    sort: "newest" | "oldest" | "site";
    limit: number;
  },
): Promise<{ requests: ApprovedRequest[] } | { error: true }> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/supplies/approved`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, ...filters }),
    });
    const payload = (await response.json()) as { outcome?: unknown; requests?: ApprovedRequest[] };
    if (payload.outcome !== "listed" || !Array.isArray(payload.requests)) return { error: true };
    return { requests: payload.requests };
  } catch {
    return { error: true };
  }
}
