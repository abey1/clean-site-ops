import { useId, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Mail,
  Map,
  MapPin,
  Tag,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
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
  "h-12 rounded-[10px] border-[#CBD5E1] bg-white pl-11 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8] focus-visible:border-[#009E60] focus-visible:ring-[#009E60]/25";

export function CreateSite({
  sessionId,
  membershipId,
  disabled = false,
  onCreated,
  onCancel,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  onCreated?: () => void;
  onCancel?: () => void;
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

  function clearFeedback() {
    setError(null);
    setNote(null);
  }

  const errorMessage = error === null ? null : SITE_ERRORS[error];
  const locked = disabled || submitting;
  const detailsInvalid = error === "site";

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6"
      aria-busy={submitting}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#009E60] sm:size-14">
          <Building2 aria-hidden="true" className="size-6 sm:size-7" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[22px] font-semibold text-[#0F172A] sm:text-[24px]">Add a site</h2>
          <p className="mt-1 text-[14px] text-[#64748B] sm:text-[15px]">
            Create a new site to manage its shifts, assignments, QR code and cleaners.
          </p>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <SiteField
            id={`${id}-name`}
            label="Site name"
            required
            icon={<Building2 aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-name`}
              name="siteName"
              autoComplete="off"
              placeholder="Enter site name (e.g. Gepps Cross Office)"
              className={fieldClassName}
              value={siteName}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !filled(siteName, 160)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setSiteName(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
          <SiteField
            id={`${id}-code`}
            label="Site code"
            required
            icon={<Tag aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-code`}
              name="siteCode"
              autoComplete="off"
              placeholder="Enter a unique site code (e.g. site123)"
              className={fieldClassName}
              value={siteCode}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !filled(siteCode, 40)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setSiteCode(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
        </div>
        <SiteField
          id={`${id}-address`}
          label="Address"
          required
          icon={<MapPin aria-hidden="true" className="size-4" />}
        >
          <Input
            id={`${id}-address`}
            name="addressLine1"
            autoComplete="off"
            placeholder="Enter street address (e.g. 123 Main Road)"
            className={fieldClassName}
            value={addressLine1}
            disabled={locked}
            aria-required="true"
            aria-invalid={detailsInvalid && !filled(addressLine1, 200)}
            aria-describedby={errorMessage ? errorId : undefined}
            onChange={(event) => {
              setAddressLine1(event.target.value);
              clearFeedback();
            }}
          />
        </SiteField>
        <SiteField
          id={`${id}-address-2`}
          label="Address line 2"
          optional
          icon={<Building2 aria-hidden="true" className="size-4" />}
        >
          <Input
            id={`${id}-address-2`}
            name="addressLine2"
            autoComplete="off"
            placeholder="Apartment, suite, unit, etc."
            className={fieldClassName}
            value={addressLine2}
            disabled={locked}
            onChange={(event) => {
              setAddressLine2(event.target.value);
              clearFeedback();
            }}
          />
        </SiteField>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          <SiteField
            id={`${id}-suburb`}
            label="Suburb"
            required
            icon={<MapPin aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-suburb`}
              name="suburb"
              autoComplete="off"
              placeholder="Enter suburb"
              className={fieldClassName}
              value={suburb}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !filled(suburb, 100)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setSuburb(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
          <SiteField
            id={`${id}-state`}
            label="State"
            required
            icon={<Map aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-state`}
              name="state"
              autoComplete="off"
              placeholder="Enter state"
              className={fieldClassName}
              value={state}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !filled(state, 100)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setState(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
          <SiteField
            id={`${id}-postcode`}
            label="Postcode"
            required
            icon={<Mail aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-postcode`}
              name="postcode"
              autoComplete="off"
              placeholder="Enter postcode (e.g. 5085)"
              className={fieldClassName}
              value={postcode}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !filled(postcode, 20)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setPostcode(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <SiteField
            id={`${id}-country`}
            label="Country"
            required
            icon={<Globe aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-country`}
              name="country"
              autoComplete="off"
              placeholder="Country"
              className={fieldClassName}
              value={country}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !filled(country, 100)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setCountry(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
          <SiteField
            id={`${id}-timezone`}
            label="Timezone"
            required
            icon={<Clock aria-hidden="true" className="size-4" />}
          >
            <Input
              id={`${id}-timezone`}
              name="timezone"
              autoComplete="off"
              placeholder="Time zone"
              className={fieldClassName}
              value={timezone}
              disabled={locked}
              aria-required="true"
              aria-invalid={detailsInvalid && !isTimeZone(timezone)}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setTimezone(event.target.value);
                clearFeedback();
              }}
            />
          </SiteField>
        </div>
        <div>
          <label htmlFor={`${id}-status`} className="text-sm font-medium text-[#0F172A]">
            Status <span className="text-[#DC2626]">*</span>
          </label>
          <div className="relative mt-1.5">
            <Activity
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 ${
                status === "ACTIVE" ? "text-[#009E60]" : "text-[#64748B]"
              }`}
            />
            <select
              id={`${id}-status`}
              name="status"
              className={`h-12 w-full appearance-none rounded-[10px] border pr-10 pl-11 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[#009E60]/25 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8] ${
                status === "ACTIVE"
                  ? "border-[#86DDB4] bg-[#ECFDF5] text-[#047857] focus-visible:border-[#009E60]"
                  : "border-[#CBD5E1] bg-white text-[#0F172A] focus-visible:border-[#009E60]"
              }`}
              value={status}
              disabled={locked}
              aria-required="true"
              onChange={(event) => {
                const next = event.target.value;
                if (next === "DRAFT" || next === "ACTIVE") {
                  setStatus(next);
                  clearFeedback();
                }
              }}
            >
              <option value="ACTIVE">Active</option>
              <option value="DRAFT">Draft</option>
            </select>
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]">
              ▾
            </span>
          </div>
        </div>
      </div>
      {note !== null ? (
        <Alert variant="success" role="status" className="mt-4">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" id={errorId} role="alert" className="mt-4">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <div className="mt-5 border-t border-[#E2E8F0] pt-4">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="inline-flex h-12 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-6 text-[15px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
            disabled={disabled}
            onClick={() => onCancel?.()}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-6 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
            disabled={locked}
          >
            {submitting ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : <Check aria-hidden="true" className="size-5" />}
            <span>{submitting ? "Saving…" : "Create site"}</span>
          </button>
        </div>
      </div>
    </form>
  );
}

function SiteField({
  id,
  label,
  required = false,
  optional = false,
  icon,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  optional?: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-[#0F172A]">
        {label}
        {required ? <span className="text-[#DC2626]"> *</span> : null}
        {optional ? <span className="font-normal text-[#64748B]"> (optional)</span> : null}
      </label>
      <div className="relative mt-1.5">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#64748B]">{icon}</span>
        {children}
      </div>
    </div>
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
