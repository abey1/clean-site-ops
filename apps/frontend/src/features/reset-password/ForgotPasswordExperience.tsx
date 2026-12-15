import { useId, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Hexagon, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "@/shell";

type RequestError = "email" | "rate" | "unavailable" | null;

const ERROR_MESSAGES: Record<Exclude<RequestError, null>, string> = {
  email: "Enter an email address.",
  rate: "Too many attempts. Try again later.",
  unavailable: "The reset message could not be requested. Try again.",
};

export function ForgotPasswordExperience() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<RequestError>(null);
  const [accepted, setAccepted] = useState(false);

  async function submit() {
    setSubmitting(true);
    setError(null);
    const result = await requestPasswordReset(email);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setAccepted(true);
  }

  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
      <Wordmark />
      <div className="w-full max-w-[440px]">
        {accepted ? <ResetRequested /> : (
          <ForgotPasswordForm
            email={email}
            submitting={submitting}
            error={error}
            onEmailChange={setEmail}
            onSubmit={() => {
              void submit();
            }}
          />
        )}
      </div>
    </div>
  );
}

function ForgotPasswordForm({
  email,
  submitting,
  error,
  onEmailChange,
  onSubmit,
}: {
  email: string;
  submitting: boolean;
  error: RequestError;
  onEmailChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const id = useId();
  const emailId = `${id}-email`;
  const errorId = `${id}-error`;
  const headingId = `${id}-heading`;
  const errorMessage = error ? ERROR_MESSAGES[error] : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (email.trim() === "") {
      event.currentTarget.reportValidity();
      return;
    }
    onSubmit();
  }

  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader>
        <CardTitle as="h1" id={headingId} className="@sm:text-[28px]">
          Forgot password
        </CardTitle>
        <CardDescription>We will email a link if this address has an account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          aria-labelledby={headingId}
          aria-busy={submitting}
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={emailId}>Email</Label>
            <Input
              id={emailId}
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              spellCheck={false}
              required
              value={email}
              disabled={submitting}
              aria-invalid={error === "email" || undefined}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => onEmailChange(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-4 pt-1">
            {errorMessage ? (
              <Alert variant="destructive" id={errorId}>
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
                  <span>Sending…</span>
                </>
              ) : (
                <span>Send reset link</span>
              )}
            </Button>
            <a href="/" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full no-underline" })}>
              Back to sign in
            </a>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ResetRequested() {
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
          <CheckCircle2 aria-hidden="true" className="size-6" />
        </span>
        <CardTitle as="h1" className="@sm:text-[28px]">
          Check your email
        </CardTitle>
        <CardDescription className="text-base leading-relaxed">
          If an account exists for that email, a reset link has been sent. The link expires in one hour.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <a href="/" className={buttonVariants({ size: "lg", className: "w-full no-underline" })}>
          Back to sign in
        </a>
      </CardContent>
    </Card>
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

async function requestPasswordReset(
  email: string,
): Promise<{ outcome: "accepted" } | { error: Exclude<RequestError, null> }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/password-reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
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
  if (body.outcome === "accepted") return { outcome: "accepted" };
  if (body.error === "email" || body.error === "rate") return { error: body.error };
  return { error: "unavailable" };
}
