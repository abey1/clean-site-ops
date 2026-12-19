import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Building,
  Building2,
  Check,
  CheckCircle2,
  CircleCheck,
  CircleMinus,
  Clock,
  FileText,
  Globe,
  Loader2,
  Mail,
  Map,
  MapPin,
  Pencil,
  Phone,
  Tag,
  User,
} from "lucide-react";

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
  "h-12 rounded-[10px] border-[#CBD5E1] bg-white pl-11 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8] focus-visible:border-[#009E60] focus-visible:ring-[#009E60]/25";

export function UpdateSite({
  sessionId,
  membershipId,
  site,
  onSaved,
  buttonClassName,
  compactTrigger = false,
  formHost = null,
  onEditingChange,
}: {
  sessionId: string;
  membershipId: string;
  site: SiteDetails & { id: string; status: SiteStatus };
  onSaved: (details: SiteDetails) => void;
  buttonClassName?: string;
  compactTrigger?: boolean;
  formHost?: HTMLElement | null;
  onEditingChange?: (open: boolean) => void;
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

  function setEditing(next: boolean) {
    setOpen(next);
    onEditingChange?.(next);
  }

  useEffect(() => {
    setOpen(false);
    setError(null);
    onEditingChange?.(false);
    // Close the form when the selected site changes. The callback is the parent setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.id]);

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
    setEditing(false);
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
            setEditing(true);
          }}
        >
          <Pencil aria-hidden="true" />
          <span className={compactTrigger ? "hidden md:inline" : undefined}>{`Edit ${site.siteName}`}</span>
        </Button>
      </div>
    );
  }

  const form = (
    <form
      onSubmit={(event) => void submit(event)}
      className="@container rounded-[16px] border border-[#E2E8F0] bg-white p-4 shadow-sm sm:p-6"
      aria-busy={submitting}
      aria-describedby={errorMessage ? errorId : undefined}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#009E60] sm:size-14">
          <Pencil aria-hidden="true" className="size-6 sm:size-7" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[22px] font-semibold text-[#0F172A] sm:text-[24px]">Edit site</h2>
          <p className="mt-1 text-[14px] text-[#64748B] sm:text-[15px]">Update the details for {site.siteName}.</p>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 @min-[640px]:grid-cols-2 @min-[640px]:gap-5">
          <SiteField id={`${id}-name`} label="Site name" required icon={<Building2 aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-name`}
              name="siteName"
              autoComplete="off"
              className={fieldClassName}
              value={siteName}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setSiteName(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
          <SiteField id={`${id}-code`} label="Site code" required icon={<Tag aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-code`}
              name="siteCode"
              autoComplete="off"
              className={fieldClassName}
              value={siteCode}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setSiteCode(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
        </div>
        <SiteField id={`${id}-client`} label="Client name" optional icon={<User aria-hidden="true" className="size-4" />}>
          <Input
            id={`${id}-client`}
            name="clientName"
            autoComplete="off"
            placeholder="Enter client name"
            className={fieldClassName}
            value={clientName}
            disabled={submitting}
            onChange={(event) => {
              setClientName(event.target.value);
              setError(null);
            }}
          />
        </SiteField>
        <SiteField id={`${id}-address`} label="Address" required icon={<MapPin aria-hidden="true" className="size-4" />}>
          <Input
            id={`${id}-address`}
            name="addressLine1"
            autoComplete="off"
            className={fieldClassName}
            value={addressLine1}
            disabled={submitting}
            aria-required="true"
            onChange={(event) => {
              setAddressLine1(event.target.value);
              setError(null);
            }}
          />
        </SiteField>
        <SiteField id={`${id}-address-2`} label="Address line 2" optional icon={<Building aria-hidden="true" className="size-4" />}>
          <Input
            id={`${id}-address-2`}
            name="addressLine2"
            autoComplete="off"
            placeholder="Apartment, suite, unit, etc."
            className={fieldClassName}
            value={addressLine2}
            disabled={submitting}
            onChange={(event) => {
              setAddressLine2(event.target.value);
              setError(null);
            }}
          />
        </SiteField>
        <div className="grid grid-cols-1 gap-4 @min-[640px]:grid-cols-2 @min-[1024px]:grid-cols-3 @min-[640px]:gap-5">
          <SiteField id={`${id}-suburb`} label="Suburb" required icon={<MapPin aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-suburb`}
              name="suburb"
              autoComplete="off"
              className={fieldClassName}
              value={suburb}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setSuburb(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
          <SiteField id={`${id}-state`} label="State" required icon={<Map aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-state`}
              name="state"
              autoComplete="off"
              className={fieldClassName}
              value={state}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setState(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
          <SiteField id={`${id}-postcode`} label="Postcode" required icon={<Mail aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-postcode`}
              name="postcode"
              autoComplete="off"
              className={fieldClassName}
              value={postcode}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setPostcode(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
        </div>
        <div className="grid grid-cols-1 gap-4 @min-[640px]:grid-cols-2 @min-[640px]:gap-5">
          <SiteField id={`${id}-country`} label="Country" required icon={<Globe aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-country`}
              name="country"
              autoComplete="off"
              className={fieldClassName}
              value={country}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setCountry(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
          <SiteField id={`${id}-timezone`} label="Timezone" required icon={<Clock aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-timezone`}
              name="timezone"
              autoComplete="off"
              className={fieldClassName}
              value={timezone}
              disabled={submitting}
              aria-required="true"
              onChange={(event) => {
                setTimezone(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
        </div>
        <div className="grid grid-cols-1 gap-4 @min-[640px]:grid-cols-2 @min-[640px]:gap-5">
          <SiteField id={`${id}-contact-name`} label="Contact name" optional icon={<User aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-contact-name`}
              name="siteContactName"
              autoComplete="off"
              placeholder="Enter contact name"
              className={fieldClassName}
              value={siteContactName}
              disabled={submitting}
              onChange={(event) => {
                setSiteContactName(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
          <SiteField id={`${id}-contact-email`} label="Contact email" optional icon={<Mail aria-hidden="true" className="size-4" />}>
            <Input
              id={`${id}-contact-email`}
              name="siteContactEmail"
              type="email"
              autoComplete="off"
              placeholder="Enter contact email"
              className={fieldClassName}
              value={siteContactEmail}
              disabled={submitting}
              onChange={(event) => {
                setSiteContactEmail(event.target.value);
                setError(null);
              }}
            />
          </SiteField>
        </div>
        <SiteField id={`${id}-phone`} label="Phone" optional icon={<Phone aria-hidden="true" className="size-4" />}>
          <Input
            id={`${id}-phone`}
            name="phone"
            autoComplete="off"
            placeholder="Enter phone number"
            className={fieldClassName}
            value={phone}
            disabled={submitting}
            onChange={(event) => {
              setPhone(event.target.value);
              setError(null);
            }}
          />
        </SiteField>
        <div>
          <label htmlFor={`${id}-access`} className="text-sm font-medium text-[#0F172A]">
            Access instructions <span className="font-normal text-[#64748B]">(optional)</span>
          </label>
          <div className="relative mt-1.5">
            <FileText aria-hidden="true" className="pointer-events-none absolute top-3.5 left-3 size-4 text-[#64748B]" />
            <textarea
              id={`${id}-access`}
              name="accessInstructions"
              placeholder="Enter access instructions"
              className="min-h-[104px] w-full rounded-[10px] border border-[#CBD5E1] bg-white py-3 pr-3 pl-11 text-[15px] text-[#0F172A] outline-none placeholder:text-[#94A3B8] focus-visible:border-[#009E60] focus-visible:ring-2 focus-visible:ring-[#009E60]/25 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
              value={accessInstructions}
              disabled={submitting}
              onChange={(event) => {
                setAccessInstructions(event.target.value);
                setError(null);
              }}
            />
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-[#0F172A]">Status</p>
          <StatusIndicator status={site.status} />
        </div>
      </div>
      {errorMessage !== null ? (
        <Alert variant="destructive" id={errorId} role="alert" className="mt-4">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <div className="mt-5 border-t border-[#E2E8F0] pt-4">
        <div className="flex flex-col-reverse gap-3 @min-[640px]:flex-row @min-[640px]:justify-end">
          <button
            type="button"
            className="inline-flex h-12 min-h-11 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-6 text-[15px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
            disabled={submitting}
            onClick={() => {
              fillFromSite();
              setEditing(false);
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-6 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
            disabled={submitting}
          >
            {submitting ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : <Check aria-hidden="true" className="size-5" />}
            <span>{submitting ? "Saving…" : "Save site"}</span>
          </button>
        </div>
      </div>
    </form>
  );

  return formHost === null ? form : createPortal(form, formHost);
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

function StatusIndicator({ status }: { status: SiteStatus }) {
  const active = status === "ACTIVE";
  const inactive = status === "INACTIVE";
  const tone = active
    ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#047857]"
    : inactive
      ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]";
  return (
    <p className={`mt-1.5 flex h-12 items-center gap-2 rounded-[10px] border px-3 text-[15px] font-medium ${tone}`}>
      {inactive ? <CircleMinus aria-hidden="true" className="size-5" /> : <CircleCheck aria-hidden="true" className="size-5" />}
      <span>{STATUS_LABELS[status]}</span>
    </p>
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
