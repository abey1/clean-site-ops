import { useState } from "react";
import { Building2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";

export function DeactivateBusiness({
  sessionId,
  membershipId,
  disabled = false,
  onDeactivated,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  onDeactivated: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const result = await requestDeactivation(sessionId, membershipId);
    if ("error" in result) {
      setSubmitting(false);
      setMessage(
        result.error === "session"
          ? "This session cannot deactivate the business. Sign in again."
          : "The business could not be deactivated. Try again.",
      );
      return;
    }
    onDeactivated();
  }

  if (!confirming) {
    return (
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={disabled || submitting}
          onClick={() => {
            setMessage(null);
            setConfirming(true);
          }}
        >
          <Building2 aria-hidden="true" />
          <span>Deactivate business</span>
        </Button>
        {message !== null ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {message}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Alert variant="warning">
        <Building2 aria-hidden="true" />
        <AlertDescription>
          Staff lose operational access. Subscription cancellation is requested. Records stay in
          the platform.
        </AlertDescription>
      </Alert>
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={disabled || submitting}
          onClick={() => {
            setConfirming(false);
            setMessage(null);
          }}
        >
          Keep the business
        </Button>
        <Button
          type="button"
          className="w-full"
          disabled={disabled || submitting}
          onClick={() => void submit()}
        >
          {submitting ? "Deactivating…" : "Confirm deactivation"}
        </Button>
      </div>
      {message !== null ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
    </div>
  );
}

async function requestDeactivation(
  sessionId: string,
  membershipId: string,
): Promise<{ outcome: "deactivated" } | { error: "session" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/business/deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "deactivated") {
    return { outcome: "deactivated" };
  }
  if (body.error === "session") return { error: "session" };
  return { error: "unavailable" };
}
