import { useState } from "react";
import { Search, User, X } from "lucide-react";

import { Input } from "@/components/ui/input";
import { InviteCleaner } from "../staff/InviteCleaner";
import { type SiteShift } from "./ShiftAssignmentCard";
import { CleanerAvatar } from "./shift-display";

type SiteCleaner = {
  userId: string;
  name: string;
  email: string;
  status: "ACTIVE" | "PAUSED";
};

export function SiteCleanersTab({
  shifts,
  loading,
  sessionId,
  membershipId,
  disabled,
}: {
  shifts: SiteShift[];
  loading: boolean;
  sessionId: string;
  membershipId: string;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const cleaners = siteCleaners(shifts);
  const needle = query.trim().toLowerCase();
  const visible = cleaners.filter((cleaner) => `${cleaner.name} ${cleaner.email}`.toLowerCase().includes(needle));

  return (
    <div className="flex flex-col gap-5">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748B]" />
        <Input
          aria-label="Search cleaners"
          className="h-12 rounded-[10px] border-[#CBD5E1] bg-white pr-10 pl-9 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8]"
          placeholder="Search cleaners by name or email address"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query !== "" ? (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-slate-100"
            onClick={() => setQuery("")}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>
      <section>
        <h3 className="mb-3 text-[19px] font-semibold text-[#0F172A]">Site cleaners</h3>
        {loading ? (
          <p role="status" className="text-sm text-[#64748B]">Loading cleaners…</p>
        ) : cleaners.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-[#64748B]">
            <User aria-hidden="true" className="size-4" />
            No cleaners are associated with this site yet.
          </p>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-[#64748B]">No cleaners match your search.</p>
            <button
              type="button"
              className="text-sm font-medium text-[#008A45] hover:underline"
              onClick={() => setQuery("")}
            >
              Clear search
            </button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {visible.map((cleaner) => (
              <li key={cleaner.userId} className="flex items-center gap-3 rounded-[12px] border border-[#E2E8F0] bg-white p-4">
                <CleanerAvatar name={cleaner.name} email={cleaner.email} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold break-words text-[#0F172A]">{cleanerTitle(cleaner)}</p>
                  {cleanerSubtitle(cleaner) !== null ? (
                    <p className="mt-0.5 text-sm break-all text-[#64748B]">{cleanerSubtitle(cleaner)}</p>
                  ) : null}
                </div>
                <span
                  className={
                    cleaner.status === "ACTIVE"
                      ? "inline-flex shrink-0 rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[13px] font-medium text-[#008A45]"
                      : "inline-flex shrink-0 rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[13px] font-medium text-[#475569]"
                  }
                >
                  {cleaner.status === "ACTIVE" ? "Active" : "Paused"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={disabled} appearance="site" />
    </div>
  );
}

function siteCleaners(shifts: SiteShift[]): SiteCleaner[] {
  const byUser = new Map<string, SiteCleaner>();
  for (const shift of shifts) {
    for (const assignment of shift.assignments) {
      if (assignment.assignmentStatus === "ENDED") continue;
      const existing = byUser.get(assignment.cleanerUserId);
      if (existing === undefined) {
        byUser.set(assignment.cleanerUserId, {
          userId: assignment.cleanerUserId,
          name: assignment.cleanerName,
          email: assignment.cleanerEmail,
          status: assignment.assignmentStatus,
        });
        continue;
      }
      if (assignment.assignmentStatus === "ACTIVE") existing.status = "ACTIVE";
    }
  }
  return [...byUser.values()].sort((left, right) => cleanerTitle(left).localeCompare(cleanerTitle(right)));
}

function cleanerTitle(cleaner: SiteCleaner): string {
  const name = cleaner.name.trim();
  const email = cleaner.email.trim();
  if (name === "" || name.toLowerCase() === email.toLowerCase()) return email === "" ? "Cleaner" : email;
  return name;
}

function cleanerSubtitle(cleaner: SiteCleaner): string | null {
  const name = cleaner.name.trim();
  const email = cleaner.email.trim();
  if (email === "" || name === "" || name.toLowerCase() === email.toLowerCase()) return null;
  return email;
}
