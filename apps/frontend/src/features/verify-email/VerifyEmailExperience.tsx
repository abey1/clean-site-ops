import { useId, useState } from "react";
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
import { shell } from "@/shell";

type VerifyError = "token" | "unavailable" | null;

const ERROR_MESSAGES: Record<Exclude<VerifyError, null>, string> = {
  token: "This verification link is not valid.",
  unavailable: "The email could not be verified. Try again.",
};

export function VerifyEmailExperience() {
  const token = new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<VerifyError>(token === "" ? "token" : null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (token === "" || submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestEmailVerification(token);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setDone(true);
  }

  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
      <Wordmark />
      <div className="w-full max-w-[440px] px-4">
        {done ? <Verified /> : (
          <VerifyEmailForm token={token} submitting={submitting} error={error} onSubmit={() => void submit()} />
        )}
      </div>
    </div>
  );
}

function VerifyEmailForm({
  token,
  submitting,
  error,
  onSubmit,
}: {
  token: string;
  submitting: boolean;
  error: VerifyError;
  onSubmit: () => void;
}) {
  const id = useId();
  const errorMessage = error ? ERROR_MESSAGES[error] : null;

  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader>
        <CardTitle as="h1" id={`${id}-heading`} className="@sm:text-[28px]">
          Verify email
        </CardTitle>
        <CardDescription>Confirm this link to verify your email address.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          aria-labelledby={`${id}-heading`}
          aria-busy={submitting}
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {errorMessage ? (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}
          {token === "" ? null : (
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : (
                <span>Verify email</span>
              )}
            </Button>
          )}
          <a href="/" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full no-underline" })}>
            Sign in
          </a>
        </form>
      </CardContent>
    </Card>
  );
}

function Verified() {
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
          <CheckCircle2 aria-hidden="true" className="size-6" />
        </span>
        <CardTitle as="h1" className="@sm:text-[28px]">
          Email verified
        </CardTitle>
        <CardDescription className="text-base leading-relaxed">
          Your email has been verified. Sign in to continue.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <a href="/" className={buttonVariants({ size: "lg", className: "w-full no-underline" })}>
          Sign in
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

async function requestEmailVerification(
  token: string,
): Promise<{ outcome: "verified" } | { error: Exclude<VerifyError, null> }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: string; error?: string };
  try {
    body = (await response.json()) as { outcome?: string; error?: string };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "verified") {
    return { outcome: "verified" };
  }
  if (body.error === "token") {
    return { error: "token" };
  }
  return { error: "unavailable" };
}
