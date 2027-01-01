import { useState } from "react";
import { AlertCircle, Loader2, OctagonMinus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type DeactivateError = "site" | "inactive" | "session" | "closed" | "unavailable";

const DEACTIVATE_ERRORS: Record<DeactivateError, string> = {
  site: "That site cannot be deactivated.",
  inactive: "This site is already inactive.",
  session: "This session cannot deactivate a site. Sign in again.",
  closed: "This business cannot deactivate a site right now.",
  unavailable: "The site could not be deactivated. Try again.",
};

export function DeactivateSite({
  sessionId,
  membershipId,
  siteId,
  siteName,
  onDeactivated,
  appearance = "button",
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  onDeactivated: () => void;
  appearance?: "button" | "menu";
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<DeactivateError | null>(null);
  const { notify } = usePageNotification();
  const errorMessage = error === null ? null : DEACTIVATE_ERRORS[error];

  async function deactivate() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestDeactivate(sessionId, membershipId, siteId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      notify({
        variant: "error",
        title: "Unable to deactivate site",
        description: DEACTIVATE_ERRORS[result.error],
      });
      return;
    }
    notify({
      variant: "success",
      title: "Site deactivated successfully",
      description: `${siteName} is now inactive.`,
    });
    onDeactivated();
  }

  if (appearance === "menu") {
    return (
      <div className="flex flex-col gap-1">
        {errorMessage !== null ? (
          <p role="alert" className="px-2 text-sm text-red-600">{errorMessage}</p>
        ) : null}
        <button
          type="button"
          role="menuitem"
          className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-[#DC2626] hover:bg-[#FEF2F2] disabled:text-slate-400"
          disabled={submitting}
          onClick={() => void deactivate()}
        >
          {submitting ? (
            <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
          ) : (
            <OctagonMinus aria-hidden="true" className="size-4" />
          )}
          <span>{submitting ? "Deactivating…" : `Deactivate ${siteName}`}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={submitting}
        onClick={() => void deactivate()}
      >
        {submitting ? (
          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <OctagonMinus aria-hidden="true" />
        )}
        <span>{submitting ? "Deactivating…" : `Deactivate ${siteName}`}</span>
      </Button>
    </div>
  );
}

async function requestDeactivate(
  sessionId: string,
  membershipId: string,
  siteId: string,
): Promise<{ outcome: "deactivated" } | { error: DeactivateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "deactivated") {
    return { outcome: "deactivated" };
  }
  if (payload.error === "site" || payload.error === "inactive" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
