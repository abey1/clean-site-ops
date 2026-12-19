import { useState } from "react";
import { AlertCircle, Loader2, QrCode } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";
import { SiteCodeLabel } from "./SiteCodeLabel";

type RegisterError = "site" | "active" | "session" | "closed" | "unavailable";

const REGISTER_ERRORS: Record<RegisterError, string> = {
  site: "That site cannot have a code.",
  active: "This site already has an active code.",
  session: "This session cannot register a site code. Sign in again.",
  closed: "This business cannot register a site code right now.",
  unavailable: "The site code could not be registered. Try again.",
};

export function RegisterSiteQr({
  sessionId,
  membershipId,
  siteId,
  siteName,
  registered,
  currentToken,
  siteActive,
  canRegister,
  onRegistered,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  siteName: string;
  registered: boolean;
  currentToken: string | null;
  siteActive: boolean;
  canRegister: boolean;
  onRegistered: (token?: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<RegisterError | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const errorMessage = error === null ? null : REGISTER_ERRORS[error];
  const shownToken = token ?? currentToken;
  const active = registered || shownToken !== null;

  async function register() {
    if (submitting || active) return;
    setSubmitting(true);
    setError(null);
    const result = await requestRegister(sessionId, membershipId, siteId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      if (result.error === "active") onRegistered();
      return;
    }
    setToken(result.token);
    onRegistered(result.token);
  }

  return (
    <div className="flex flex-col gap-3">
      {shownToken !== null ? (
        <SiteCodeLabel
          siteName={siteName}
          token={shownToken}
          kind="current"
          labelStatus="ACTIVE"
          siteActive={siteActive}
        />
      ) : null}
      {active && shownToken === null ? (
        <p className="text-sm text-[#64748B]">
          This site code was saved before codes stayed visible. Replace it to get one you can print again.
        </p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {active || !canRegister ? null : (
        <Button
          type="button"
          variant="outline"
          className="h-12 w-full rounded-[12px] border-[#CBD5E1] bg-white text-[15px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
          disabled={submitting}
          onClick={() => void register()}
        >
          {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <QrCode aria-hidden="true" />}
          <span>{submitting ? "Registering site code…" : `Register a site code for ${siteName}`}</span>
        </Button>
      )}
    </div>
  );
}

async function requestRegister(
  sessionId: string,
  membershipId: string,
  siteId: string,
): Promise<{ token: string } | { error: RegisterError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/qr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; token?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; token?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "registered" && typeof payload.token === "string" && payload.token.length > 0) {
    return { token: payload.token };
  }
  if (payload.error === "site" || payload.error === "active" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
