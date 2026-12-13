import { useId, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, MapPin } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type SiteError = "site" | "code" | "session" | "closed" | "unavailable";
type SiteStatus = "DRAFT" | "ACTIVE";

const SITE_ERRORS: Record<SiteError, string> = {
  site: "Check the site details. Name, code, address, suburb, state, postcode, country, and a valid time zone are required.",
  code: "A site with that code already exists.",
  session: "This session cannot add a site. Sign in again.",
  closed: "This business cannot add a site right now.",
  unavailable: "The site could not be created. Try again.",
};

const fieldClassName =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-input-background px-3.5 text-base text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70";

export function CreateSite({
  sessionId,
  membershipId,
  disabled = false,
  onCreated,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  onCreated?: () => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const [siteName, setSiteName] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [suburb, setSuburb] = useState("");
  const [state, setState] = useState("");
  const [postcode, setPostcode] = useState("");
  const [country, setCountry] = useState("Australia");
  const [timezone, setTimezone] = useState("Australia/Adelaide");
  const [status, setStatus] = useState<SiteStatus>("ACTIVE");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<SiteError | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || disabled) return;
    setError(null);
    setNote(null);
    if (!complete({ siteName, siteCode, addressLine1, suburb, state, postcode, country, timezone })) {
      setError("site");
      return;
    }
    setSubmitting(true);
    const result = await requestSite(sessionId, membershipId, {
      siteName,
      siteCode,
      addressLine1,
      addressLine2,
      suburb,
      state,
      postcode,
      country,
      timezone,
      status,
    });
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setSiteName("");
    setSiteCode("");
    setAddressLine1("");
    setAddressLine2("");
    setSuburb("");
    setState("");
    setPostcode("");
    setCountry("Australia");
    setTimezone("Australia/Adelaide");
    setStatus("ACTIVE");
    setNote("The site was created.");
    onCreated?.();
  }

  const errorMessage = error === null ? null : SITE_ERRORS[error];
  const locked = disabled || submitting;

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" aria-busy={submitting}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-name`}>Add a site</Label>
        <Input
          id={`${id}-name`}
          name="siteName"
          autoComplete="off"
          placeholder="Site name"
          value={siteName}
          disabled={locked}
          aria-invalid={error === "site" || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          onChange={(event) => {
            setSiteName(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
      </div>
      <Input
        id={`${id}-code`}
        name="siteCode"
        autoComplete="off"
        placeholder="Site code"
        aria-label="Site code"
        value={siteCode}
        disabled={locked}
        onChange={(event) => {
          setSiteCode(event.target.value);
          setError(null);
          setNote(null);
        }}
      />
      <Input
        id={`${id}-address`}
        name="addressLine1"
        autoComplete="off"
        placeholder="Address"
        aria-label="Address"
        value={addressLine1}
        disabled={locked}
        onChange={(event) => {
          setAddressLine1(event.target.value);
          setError(null);
          setNote(null);
        }}
      />
      <Input
        id={`${id}-address-2`}
        name="addressLine2"
        autoComplete="off"
        placeholder="Address line 2 (optional)"
        aria-label="Address line 2"
        value={addressLine2}
        disabled={locked}
        onChange={(event) => {
          setAddressLine2(event.target.value);
          setError(null);
          setNote(null);
        }}
      />
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-3">
        <Input
          id={`${id}-suburb`}
          name="suburb"
          autoComplete="off"
          placeholder="Suburb"
          aria-label="Suburb"
          value={suburb}
          disabled={locked}
          onChange={(event) => {
            setSuburb(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
        <Input
          id={`${id}-state`}
          name="state"
          autoComplete="off"
          placeholder="State"
          aria-label="State"
          value={state}
          disabled={locked}
          onChange={(event) => {
            setState(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
        <Input
          id={`${id}-postcode`}
          name="postcode"
          autoComplete="off"
          placeholder="Postcode"
          aria-label="Postcode"
          value={postcode}
          disabled={locked}
          onChange={(event) => {
            setPostcode(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
        <Input
          id={`${id}-country`}
          name="country"
          autoComplete="off"
          placeholder="Country"
          aria-label="Country"
          value={country}
          disabled={locked}
          onChange={(event) => {
            setCountry(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
        <Input
          id={`${id}-timezone`}
          name="timezone"
          autoComplete="off"
          placeholder="Time zone"
          aria-label="Time zone"
          value={timezone}
          disabled={locked}
          onChange={(event) => {
            setTimezone(event.target.value);
            setError(null);
            setNote(null);
          }}
        />
      </div>
      <select
        id={`${id}-status`}
        name="status"
        aria-label="Status"
        className={fieldClassName}
        value={status}
        disabled={locked}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "DRAFT" || next === "ACTIVE") {
            setStatus(next);
            setError(null);
            setNote(null);
          }
        }}
      >
        <option value="ACTIVE">Active</option>
        <option value="DRAFT">Draft</option>
      </select>
      {note !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" id={errorId} role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="submit"
        variant="outline"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={locked}
      >
        {submitting ? (
          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <MapPin aria-hidden="true" />
        )}
        <span>{submitting ? "Saving…" : "Create site"}</span>
      </Button>
    </form>
  );
}

function complete(fields: {
  siteName: string;
  siteCode: string;
  addressLine1: string;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  timezone: string;
}): boolean {
  return (
    filled(fields.siteName, 160) &&
    filled(fields.siteCode, 40) &&
    filled(fields.addressLine1, 200) &&
    filled(fields.suburb, 100) &&
    filled(fields.state, 100) &&
    filled(fields.postcode, 20) &&
    filled(fields.country, 100) &&
    isTimeZone(fields.timezone)
  );
}

function filled(value: string, maxLength: number): boolean {
  const trimmed = value.trim();
  return trimmed !== "" && trimmed.length <= maxLength;
}

function isTimeZone(value: string): boolean {
  const zone = value.trim();
  if (zone === "" || zone.length > 64) return false;
  try {
    Intl.DateTimeFormat("en-AU", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

async function requestSite(
  sessionId: string,
  membershipId: string,
  site: {
    siteName: string;
    siteCode: string;
    addressLine1: string;
    addressLine2: string;
    suburb: string;
    state: string;
    postcode: string;
    country: string;
    timezone: string;
    status: SiteStatus;
  },
): Promise<{ outcome: "created" } | { error: SiteError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, ...site }),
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
  if (payload.outcome === "created") {
    return { outcome: "created" };
  }
  if (payload.error === "site" || payload.error === "code" || payload.error === "session") {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
