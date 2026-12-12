import { useId, useState, type FormEvent } from "react";
import { AlertCircle, Hexagon, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

const planCodes = ["BASIC", "BUSINESS", "PROFESSIONAL"] as const;

type PlanCode = (typeof planCodes)[number];

type Field =
  | "name"
  | "email"
  | "password"
  | "legalName"
  | "businessEmail"
  | "timezone";

type FormError = Field | "email-taken" | "registration" | "unavailable";

const plan = readPlan();

export function RegisterExperience() {
  if (plan === null) {
    return (
      <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:py-12">
        <Wordmark />
        <div className="flex w-full max-w-md flex-col gap-4 px-4">
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>Choose Basic, Business, or Professional before registering.</AlertDescription>
          </Alert>
          <a href="/plans" className="text-sm font-medium text-primary">
            View plans
          </a>
        </div>
      </div>
    );
  }
  return <RegistrationForm plan={plan} />;
}

function RegistrationForm({ plan }: { plan: PlanCode }) {
  const id = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [legalName, setLegalName] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [timezone, setTimezone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [registered, setRegistered] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const problem = validate({ name, email, password, legalName, businessEmail, timezone });
    if (problem !== null) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`${shell.apiBaseUrl}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan,
          name: name.trim(),
          email: email.trim(),
          password,
          legalName: legalName.trim(),
          businessEmail: businessEmail.trim(),
          timezone: timezone.trim(),
        }),
      });
      const body: unknown = await response.json();
      if (response.status === 409 && isError(body, "email")) {
        setError("email-taken");
        return;
      }
      if (response.ok && isOutcome(body, "registered")) {
        setRegistered(true);
        return;
      }
      setError(response.status === 503 ? "unavailable" : "registration");
    } catch {
      setError("unavailable");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:py-12">
      <Wordmark />
      <div className="w-full max-w-md px-4">
        <Card className="@sm:px-8 @sm:py-8">
          <CardHeader>
            <CardTitle as="h1" id={`${id}-heading`} className="@sm:text-[28px]">
              Register
            </CardTitle>
            <CardDescription>Plan: {plan}. Prices are shown before GST on the plans page.</CardDescription>
          </CardHeader>
          <CardContent>
            {registered ? (
              <div className="flex flex-col gap-4">
                <p role="status">
                  Your account has been created. A verification message has been sent. Sign in to
                  continue.
                </p>
                <a href="/" className="text-sm font-medium text-primary">
                  Sign in
                </a>
              </div>
            ) : (
              <form
                aria-labelledby={`${id}-heading`}
                aria-busy={submitting}
                onSubmit={handleSubmit}
                className="flex flex-col gap-5"
                noValidate
              >
                <Field
                  id={`${id}-name`}
                  label="Your name"
                  value={name}
                  autoComplete="name"
                  onChange={setName}
                />
                <Field
                  id={`${id}-email`}
                  label="Email"
                  type="email"
                  value={email}
                  autoComplete="email"
                  onChange={setEmail}
                />
                <Field
                  id={`${id}-password`}
                  label="Password"
                  type="password"
                  value={password}
                  autoComplete="new-password"
                  onChange={setPassword}
                />
                <Field
                  id={`${id}-legal-name`}
                  label="Business legal name"
                  value={legalName}
                  autoComplete="organization"
                  onChange={setLegalName}
                />
                <Field
                  id={`${id}-business-email`}
                  label="Business email"
                  type="email"
                  value={businessEmail}
                  autoComplete="email"
                  onChange={setBusinessEmail}
                />
                <Field
                  id={`${id}-timezone`}
                  label="Timezone"
                  value={timezone}
                  autoComplete="off"
                  onChange={setTimezone}
                  placeholder="Australia/Adelaide"
                />
                {error !== null ? (
                  <Alert variant="destructive">
                    <AlertCircle aria-hidden="true" />
                    <AlertDescription>{messageFor(error)}</AlertDescription>
                  </Alert>
                ) : null}
                {error === "email-taken" ? (
                  <a href="/" className="text-sm font-medium text-primary">
                    Sign in
                  </a>
                ) : null}
                <Button type="submit" size="lg" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
                      Creating account…
                    </>
                  ) : (
                    "Create account"
                  )}
                </Button>
                <a href="/plans" className="text-center text-sm font-medium text-primary">
                  Choose another plan
                </a>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email" | "password";
  autoComplete: string;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function Wordmark() {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex size-8 items-center justify-center rounded-lg bg-brand text-primary-foreground scheme-light"
      >
        <Hexagon className="size-[18px] text-white" strokeWidth={2.25} />
      </span>
      <span className="text-[17px] font-semibold tracking-tight text-foreground">
        CleanSite <span className="text-primary">Ops</span>
      </span>
    </div>
  );
}

function readPlan(): PlanCode | null {
  const value = new URLSearchParams(window.location.search).get("plan");
  if (value === "BASIC" || value === "BUSINESS" || value === "PROFESSIONAL") return value;
  return null;
}

function validate(fields: Record<Field, string>): Field | null {
  if (fields.name.trim() === "") return "name";
  if (fields.name.trim().length > 160) return "name";
  if (!isEmail(fields.email)) return "email";
  if (fields.password === "") return "password";
  if (fields.legalName.trim() === "") return "legalName";
  if (fields.legalName.trim().length > 200) return "legalName";
  if (!isEmail(fields.businessEmail)) return "businessEmail";
  if (!isTimeZone(fields.timezone)) return "timezone";
  return null;
}

function isEmail(value: string): boolean {
  const email = value.trim();
  return email.length > 0 && email.length <= 254 && email.includes("@") && !email.includes(" ");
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

function messageFor(error: FormError): string {
  switch (error) {
    case "name":
      return "Enter your name, using 160 characters or fewer.";
    case "email":
      return "Enter a valid email address.";
    case "password":
      return "Enter a password.";
    case "legalName":
      return "Enter the business legal name, using 200 characters or fewer.";
    case "businessEmail":
      return "Enter a valid business email address.";
    case "timezone":
      return "Enter a valid timezone, such as Australia/Adelaide.";
    case "email-taken":
      return "An account with this email already exists. Sign in to continue with that business.";
    case "registration":
      return "Check the form and try again.";
    case "unavailable":
      return "The account could not be created. Try again.";
  }
}

function isError(body: unknown, code: string): boolean {
  return body !== null && typeof body === "object" && "error" in body && body.error === code;
}

function isOutcome(body: unknown, outcome: string): boolean {
  return body !== null && typeof body === "object" && "outcome" in body && body.outcome === outcome;
}
