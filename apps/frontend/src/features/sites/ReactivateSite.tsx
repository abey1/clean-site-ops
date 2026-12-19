import { useState } from "react";
import { Loader2, Play } from "lucide-react";

import { shell } from "../../shell";

type ReactivateError = "site" | "active" | "session" | "closed" | "unavailable";

const REACTIVATE_ERRORS: Record<ReactivateError, string> = {
  site: "That site cannot be activated.",
  active: "This site is already active.",
  session: "This session cannot activate a site. Sign in again.",
  closed: "This business cannot activate a site right now.",
  unavailable: "The site could not be activated. Try again.",
};

export function InactiveSiteBanner({
  sessionId,
  membershipId,
  siteId,
  message = "This site is inactive. Assignments cannot be changed while it is inactive.",
  activateAppearance = "danger",
  onReactivated,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  message?: string;
  activateAppearance?: "danger" | "activate";
  onReactivated: (status: "DRAFT" | "ACTIVE") => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ReactivateError | null>(null);
  const errorMessage = error === null ? null : REACTIVATE_ERRORS[error];

  async function activate() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestReactivate(sessionId, membershipId, siteId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onReactivated(result.status);
  }

  return (
    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-6 sm:px-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-[#991B1B]">{message}</p>
        <button
          type="button"
          className={
            activateAppearance === "activate"
              ? "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#009E60] bg-white px-5 text-sm font-medium text-[#008A45] hover:bg-[#F0FDF7] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:border-[#86DDB4] disabled:text-[#86DDB4] sm:ml-4"
              : "inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-medium text-white hover:bg-[#B91C1C] focus-visible:ring-2 focus-visible:ring-[#DC2626] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#FECACA] disabled:text-[#991B1B] sm:ml-4"
          }
          disabled={submitting}
          onClick={() => void activate()}
        >
          {submitting ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : activateAppearance === "activate" ? <Play aria-hidden="true" className="size-4" /> : null}
          {submitting ? "Activating…" : "Activate"}
        </button>
      </div>
      {errorMessage !== null ? (
        <p role="alert" className="mt-3 text-sm text-[#991B1B]">{errorMessage}</p>
      ) : null}
    </div>
  );
}

async function requestReactivate(
  sessionId: string,
  membershipId: string,
  siteId: string,
): Promise<{ outcome: "reactivated"; status: "DRAFT" | "ACTIVE" } | { error: ReactivateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/reactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; status?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; status?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "reactivated" && (payload.status === "DRAFT" || payload.status === "ACTIVE")) {
    return { outcome: "reactivated", status: payload.status };
  }
  if (payload.error === "site" || payload.error === "active" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
