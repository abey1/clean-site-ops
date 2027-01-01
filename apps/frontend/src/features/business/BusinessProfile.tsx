import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Building2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { preparePhotograph } from "../photographs/prepare-photograph";
import { usePageNotification } from "../shell/page-notification";
import { browserStorageUrl, shell } from "../../shell";

type ProfileFields = {
  tradingName: string;
  businessEmail: string;
  businessPhone: string;
  addressLine1: string;
  addressLine2: string;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
};

const emptyProfile: ProfileFields = {
  tradingName: "",
  businessEmail: "",
  businessPhone: "",
  addressLine1: "",
  addressLine2: "",
  suburb: "",
  state: "",
  postcode: "",
  country: "",
};

export function BusinessProfile({ sessionId, membershipId }: { sessionId: string; membershipId: string }) {
  const [fields, setFields] = useState<ProfileFields>(emptyProfile);
  const [logo, setLogo] = useState<"none" | "pending" | "ready">("none");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const { notify } = usePageNotification();
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadProfile(sessionId, membershipId).then((profile) => {
      if (cancelled || profile === null) return;
      setFields(profile.fields);
      setLogo(profile.logo);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);
  if (!ready) return null;
  function change(name: keyof ProfileFields, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(false);
    void saveProfile({ sessionId, membershipId, ...fields }).then((saved) => {
      setSaving(false);
      if (saved === null) {
        setError(true);
        return;
      }
      setFields(saved.fields);
      setLogo(saved.logo);
      notify({
        variant: "success",
        title: "Business settings saved",
        description: "The business profile has been saved.",
      });
    });
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Building2 aria-hidden="true" className="size-4 shrink-0" />
        <span>Business profile</span>
      </h2>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The business profile could not be saved.</AlertDescription>
        </Alert>
      ) : null}
      <form className="flex flex-col gap-3" onSubmit={save}>
        <Field label="Trading name" value={fields.tradingName} onChange={(value) => change("tradingName", value)} />
        <Field label="Business email" value={fields.businessEmail} onChange={(value) => change("businessEmail", value)} />
        <Field label="Business phone" value={fields.businessPhone} onChange={(value) => change("businessPhone", value)} />
        <Field label="Address" value={fields.addressLine1} onChange={(value) => change("addressLine1", value)} />
        <Field label="Address line 2" value={fields.addressLine2} onChange={(value) => change("addressLine2", value)} />
        <Field label="Suburb" value={fields.suburb} onChange={(value) => change("suburb", value)} />
        <Field label="State" value={fields.state} onChange={(value) => change("state", value)} />
        <Field label="Postcode" value={fields.postcode} onChange={(value) => change("postcode", value)} />
        <Field label="Country" value={fields.country} onChange={(value) => change("country", value)} />
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
          <span>{saving ? "Saving…" : "Save profile"}</span>
        </Button>
        <Button
          type="button"
          disabled={saving}
          onClick={() => {
            if (saving) return;
            setSaving(true);
            setError(false);
            void updateDetails({ sessionId, membershipId, ...fields }).then((updated) => {
              setSaving(false);
              if (!updated) {
                setError(true);
                return;
              }
              notify({
                variant: "success",
                title: "Business settings saved",
                description: "The business details have been updated.",
              });
            });
          }}
        >
          <span>Update business</span>
        </Button>
      </form>
      <LogoUpload
        sessionId={sessionId}
        membershipId={membershipId}
        logo={logo}
        onSaved={() => {
          setLogo("pending");
          notify({
            variant: "success",
            title: "Business settings saved",
            description: "The business logo has been saved.",
          });
          setError(false);
        }}
      />
    </section>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      <Input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function LogoUpload({
  sessionId,
  membershipId,
  logo,
  onSaved,
}: {
  sessionId: string;
  membershipId: string;
  logo: "none" | "pending" | "ready";
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  if (logo === "ready") return <p className="text-sm text-muted-foreground">The logo is on the business profile.</p>;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="business-logo">Business logo</Label>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The logo could not be saved.</AlertDescription>
        </Alert>
      ) : null}
      <Input
        id="business-logo"
        aria-label="Business logo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={saving}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file === undefined || saving) return;
          setSaving(true);
          setError(false);
          void storeLogo(sessionId, membershipId, file).then((stored) => {
            setSaving(false);
            if (!stored) {
              setError(true);
              return;
            }
            onSaved();
          });
        }}
      />
    </div>
  );
}

async function updateDetails(input: ProfileFields & { sessionId: string; membershipId: string }): Promise<boolean> {
  const response = await fetch(`${shell.apiBaseUrl}/business/details`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: input.sessionId,
      membershipId: input.membershipId,
      businessEmail: input.businessEmail,
      businessPhone: input.businessPhone,
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2,
      suburb: input.suburb,
      state: input.state,
      postcode: input.postcode,
      country: input.country,
    }),
  });
  const payload = (await response.json()) as { outcome?: unknown };
  return payload.outcome === "updated";
}

async function loadProfile(sessionId: string, membershipId: string): Promise<{ fields: ProfileFields; logo: "none" | "pending" | "ready" } | null> {
  const response = await fetch(`${shell.apiBaseUrl}/business/profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const payload = (await response.json()) as { outcome?: unknown; profile?: BusinessProfileDetails };
  if (payload.outcome !== "listed" || payload.profile === undefined) return null;
  return { fields: fieldsFrom(payload.profile), logo: payload.profile.logo };
}

async function saveProfile(input: ProfileFields & { sessionId: string; membershipId: string }): Promise<{ fields: ProfileFields; logo: "none" | "pending" | "ready" } | null> {
  const response = await fetch(`${shell.apiBaseUrl}/business/profile/save`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; profile?: BusinessProfileDetails };
  if (payload.outcome !== "saved" || payload.profile === undefined) return null;
  return { fields: fieldsFrom(payload.profile), logo: payload.profile.logo };
}

type BusinessProfileDetails = {
  tradingName: string | null;
  businessEmail: string;
  businessPhone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  country: string | null;
  logo: "none" | "pending" | "ready";
};

function fieldsFrom(profile: BusinessProfileDetails): ProfileFields {
  return {
    tradingName: profile.tradingName ?? "",
    businessEmail: profile.businessEmail ?? "",
    businessPhone: profile.businessPhone ?? "",
    addressLine1: profile.addressLine1 ?? "",
    addressLine2: profile.addressLine2 ?? "",
    suburb: profile.suburb ?? "",
    state: profile.state ?? "",
    postcode: profile.postcode ?? "",
    country: profile.country ?? "",
  };
}

async function storeLogo(sessionId: string, membershipId: string, file: File): Promise<boolean> {
  const prepared = await preparePhotograph(file, shell.apiBaseUrl);
  if ("error" in prepared) return false;
  const authorised = await fetch(`${shell.apiBaseUrl}/business/profile/logo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId }),
  });
  const upload = (await authorised.json()) as { outcome?: unknown; attachmentId?: unknown; uploadUrl?: unknown };
  if (upload.outcome !== "authorised" || typeof upload.uploadUrl !== "string" || typeof upload.attachmentId !== "string") return false;
  const stored = await fetch(browserStorageUrl(upload.uploadUrl), {
    method: "PUT",
    headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/webp" },
    body: prepared.photograph.blob,
  });
  if (!stored.ok) return false;
  const ready = await fetch(`${shell.apiBaseUrl}/business/profile/logo/ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, membershipId, attachmentId: upload.attachmentId }),
  });
  const queued = (await ready.json()) as { outcome?: unknown };
  return queued.outcome === "queued";
}
