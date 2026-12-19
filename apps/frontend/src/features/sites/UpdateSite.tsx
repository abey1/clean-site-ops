import { useId, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Pencil } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shell } from "../../shell";

type SiteStatus = "DRAFT" | "ACTIVE" | "INACTIVE";

export type SiteDetails = {
  siteCode: string;
  siteName: string;
  clientName: string | null;
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  siteContactName: string | null;
  siteContactEmail: string | null;
  phone: string | null;
  timezone: string;
  accessInstructions: string | null;
};

type UpdateError = "details" | "code" | "site" | "session" | "closed" | "unavailable";

const UPDATE_ERRORS: Record<UpdateError, string> = {
  details:
    "Check the site details. Name, code, address, suburb, state, postcode, country, and a valid time zone are required. Leave the contact email blank or enter a valid address.",
  code: "A site with that code already exists.",
  site: "That site cannot be updated.",
  session: "This session cannot update a site. Sign in again.",
  closed: "This business cannot update a site right now.",
  unavailable: "The site could not be updated. Try again.",
};

const STATUS_LABELS: Record<SiteStatus, string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

const fieldClassName =
  "flex min-h-24 w-full min-w-0 rounded-md border border-input bg-input-background px-3.5 py-2 text-base text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70";

export function UpdateSite({
  sessionId,
  membershipId,
  site,
  onSaved,
  buttonClassName,
  compactTrigger = false,
}: {
  sessionId: string;
  membershipId: string;
  site: SiteDetails & { id: string; status: SiteStatus };
  onSaved: (details: SiteDetails) => void;
  buttonClassName?: string;
  compactTrigger?: boolean;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const [open, setOpen] = useState(false);
  const [siteName, setSiteName] = useState(site.siteName);
  const [siteCode, setSiteCode] = useState(site.siteCode);
  const [clientName, setClientName] = useState(site.clientName ?? "");
  const [addressLine1, setAddressLine1] = useState(site.addressLine1);
  const [addressLine2, setAddressLine2] = useState(site.addressLine2 ?? "");
  const [suburb, setSuburb] = useState(site.suburb);
  const [state, setState] = useState(site.state);
  const [postcode, setPostcode] = useState(site.postcode);
  const [country, setCountry] = useState(site.country);
  const [timezone, setTimezone] = useState(site.timezone);
  const [siteContactName, setSiteContactName] = useState(site.siteContactName ?? "");
  const [siteContactEmail, setSiteContactEmail] = useState(site.siteContactEmail ?? "");
  const [phone, setPhone] = useState(site.phone ?? "");
  const [accessInstructions, setAccessInstructions] = useState(site.accessInstructions ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<UpdateError | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function fillFromSite() {
    setSiteName(site.siteName);
    setSiteCode(site.siteCode);
    setClientName(site.clientName ?? "");
    setAddressLine1(site.addressLine1);
    setAddressLine2(site.addressLine2 ?? "");
    setSuburb(site.suburb);
    setState(site.state);
    setPostcode(site.postcode);
    setCountry(site.country);
    setTimezone(site.timezone);
    setSiteContactName(site.siteContactName ?? "");
    setSiteContactEmail(site.siteContactEmail ?? "");
    setPhone(site.phone ?? "");
    setAccessInstructions(site.accessInstructions ?? "");
    setError(null);
    setNote(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNote(null);
    setSubmitting(true);
    const result = await requestUpdate(sessionId, membershipId, site.id, {
      siteName,
      siteCode,
      clientName,
      addressLine1,
      addressLine2,
      suburb,
      state,
      postcode,
      country,
      timezone,
      siteContactName,
      siteContactEmail,
      phone,
      accessInstructions,
    });
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const saved = blankToNull({
      siteName,
      siteCode,
      clientName,
      addressLine1,
      addressLine2,
      suburb,
      state,
      postcode,
      country,
      timezone,
      siteContactName,
      siteContactEmail,
      phone,
      accessInstructions,
    });
    onSaved(saved);
    setNote("The site was saved.");
    setOpen(false);
  }

  const errorMessage = error === null ? null : UPDATE_ERRORS[error];

  if (!open) {
    return (
      <div className={`flex flex-col gap-2 ${buttonClassName === undefined ? "mt-2" : ""}`}>
        {note !== null ? (
          <Alert variant="success" role="status">
            <CheckCircle2 aria-hidden="true" />
            <AlertDescription>{note}</AlertDescription>
          </Alert>
        ) : null}
        <Button
          type="button"
          variant="outline"
          aria-label={`Edit ${site.siteName}`}
          className={buttonClassName ?? "w-full @sm:w-auto @sm:self-start"}
          onClick={() => {
            fillFromSite();
            setOpen(true);
          }}
        >
          <Pencil aria-hidden="true" />
          <span className={compactTrigger ? "hidden md:inline" : undefined}>{`Edit ${site.siteName}`}</span>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-2 flex flex-col gap-3" aria-busy={submitting}>
      <Input
        id={`${id}-name`}
        name="siteName"
        aria-label={`Site name for ${site.siteName}`}
        value={siteName}
        disabled={submitting}
        onChange={(event) => {
          setSiteName(event.target.value);
          setError(null);
        }}
      />
      <Input
        id={`${id}-code`}
        name="siteCode"
        aria-label="Site code"
        value={siteCode}
        disabled={submitting}
        onChange={(event) => {
          setSiteCode(event.target.value);
          setError(null);
        }}
      />
      <Input
        id={`${id}-client`}
        name="clientName"
        aria-label="Client name"
        placeholder="Client name (optional)"
        value={clientName}
        disabled={submitting}
        onChange={(event) => {
          setClientName(event.target.value);
          setError(null);
        }}
      />
      <Input
        id={`${id}-address`}
        name="addressLine1"
        aria-label="Address"
        value={addressLine1}
        disabled={submitting}
        onChange={(event) => {
          setAddressLine1(event.target.value);
          setError(null);
        }}
      />
      <Input
        id={`${id}-address-2`}
        name="addressLine2"
        aria-label="Address line 2"
        placeholder="Address line 2 (optional)"
        value={addressLine2}
        disabled={submitting}
        onChange={(event) => {
          setAddressLine2(event.target.value);
          setError(null);
        }}
      />
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-3">
        <Input
          aria-label="Suburb"
          value={suburb}
          disabled={submitting}
          onChange={(event) => {
            setSuburb(event.target.value);
            setError(null);
          }}
        />
        <Input
          aria-label="State"
          value={state}
          disabled={submitting}
          onChange={(event) => {
            setState(event.target.value);
            setError(null);
          }}
        />
        <Input
          aria-label="Postcode"
          value={postcode}
          disabled={submitting}
          onChange={(event) => {
            setPostcode(event.target.value);
            setError(null);
          }}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
        <Input
          aria-label="Country"
          value={country}
          disabled={submitting}
          onChange={(event) => {
            setCountry(event.target.value);
            setError(null);
          }}
        />
        <Input
          aria-label="Time zone"
          value={timezone}
          disabled={submitting}
          onChange={(event) => {
            setTimezone(event.target.value);
            setError(null);
          }}
        />
      </div>
      <Input
        aria-label="Contact name"
        placeholder="Contact name (optional)"
        value={siteContactName}
        disabled={submitting}
        onChange={(event) => {
          setSiteContactName(event.target.value);
          setError(null);
        }}
      />
      <Input
        aria-label="Contact email"
        type="email"
        placeholder="Contact email (optional)"
        value={siteContactEmail}
        disabled={submitting}
        onChange={(event) => {
          setSiteContactEmail(event.target.value);
          setError(null);
        }}
      />
      <Input
        aria-label="Phone"
        placeholder="Phone (optional)"
        value={phone}
        disabled={submitting}
        onChange={(event) => {
          setPhone(event.target.value);
          setError(null);
        }}
      />
      <textarea
        aria-label="Access instructions"
        placeholder="Access instructions (optional)"
        className={fieldClassName}
        value={accessInstructions}
        disabled={submitting}
        onChange={(event) => {
          setAccessInstructions(event.target.value);
          setError(null);
        }}
      />
      <p className="text-sm text-muted-foreground">Status: {STATUS_LABELS[site.status]}</p>
      {errorMessage !== null ? (
        <Alert variant="destructive" id={errorId} role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-2 @sm:flex-row">
        <Button type="submit" variant="outline" disabled={submitting}>
          {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Pencil aria-hidden="true" />}
          <span>{submitting ? "Saving…" : "Save site"}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={() => {
            fillFromSite();
            setOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function blankToNull(fields: {
  siteName: string;
  siteCode: string;
  clientName: string;
  addressLine1: string;
  addressLine2: string;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  timezone: string;
  siteContactName: string;
  siteContactEmail: string;
  phone: string;
  accessInstructions: string;
}): SiteDetails {
  return {
    siteName: fields.siteName.trim(),
    siteCode: fields.siteCode.trim(),
    clientName: emptyToNull(fields.clientName),
    addressLine1: fields.addressLine1.trim(),
    addressLine2: emptyToNull(fields.addressLine2),
    suburb: fields.suburb.trim(),
    state: fields.state.trim(),
    postcode: fields.postcode.trim(),
    country: fields.country.trim(),
    timezone: fields.timezone.trim(),
    siteContactName: emptyToNull(fields.siteContactName),
    siteContactEmail: emptyToNull(fields.siteContactEmail)?.toLowerCase() ?? null,
    phone: emptyToNull(fields.phone),
    accessInstructions: emptyToNull(fields.accessInstructions),
  };
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

async function requestUpdate(
  sessionId: string,
  membershipId: string,
  siteId: string,
  site: {
    siteName: string;
    siteCode: string;
    clientName: string;
    addressLine1: string;
    addressLine2: string;
    suburb: string;
    state: string;
    postcode: string;
    country: string;
    timezone: string;
    siteContactName: string;
    siteContactEmail: string;
    phone: string;
    accessInstructions: string;
  },
): Promise<{ outcome: "updated" } | { error: UpdateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId, ...site }),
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
  if (payload.outcome === "updated") {
    return { outcome: "updated" };
  }
  if (
    payload.error === "details" ||
    payload.error === "code" ||
    payload.error === "site" ||
    payload.error === "session"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
