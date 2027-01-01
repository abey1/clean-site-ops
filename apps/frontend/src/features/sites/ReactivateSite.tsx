import { useState } from "react";
import { CircleMinus, Play } from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { usePageNotification } from "../shell/page-notification";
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
  description,
  canActivate = true,
  onReactivated,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  description: string;
  canActivate?: boolean;
  onReactivated: (status: "DRAFT" | "ACTIVE") => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ReactivateError | null>(null);
  const errorMessage = error === null ? null : REACTIVATE_ERRORS[error];
  const { notify } = usePageNotification();

  async function activate() {
    if (submitting || !canActivate) return;
    setSubmitting(true);
    setError(null);
    const result = await requestReactivate(sessionId, membershipId, siteId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      notify({
        variant: "error",
        title: "Unable to activate site",
        description: REACTIVATE_ERRORS[result.error],
      });
      return;
    }
    notify({
      variant: "success",
      title: "Site activated successfully",
      description: "This site is active again.",
    });
    onReactivated(result.status);
  }

  return (
    <div className="flex flex-col gap-2">
      <AnnouncementBanner
        variant="error"
        title="Site is inactive"
        description={description}
        icon={<CircleMinus aria-hidden="true" className="size-5" />}
        {...(canActivate
          ? {
              action: {
                label: "Activate",
                loadingLabel: "Activating…",
                icon: <Play aria-hidden="true" className="size-4" />,
                onClick: () => void activate(),
                loading: submitting,
                disabled: submitting,
                tone: "positive" as const,
              },
            }
          : {})}
      />
      {errorMessage !== null ? (
        <p role="alert" className="text-sm text-[#991B1B]">{errorMessage}</p>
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
