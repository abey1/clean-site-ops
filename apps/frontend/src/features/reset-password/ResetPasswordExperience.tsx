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

type ResetError = "token" | "password" | "rate" | "unavailable" | null;

const ERROR_MESSAGES: Record<Exclude<ResetError, null>, string> = {
  token: "This reset link is not valid. Request a new one.",
  password: "Enter a new password.",
  rate: "Too many attempts. Try again later.",
  unavailable: "The password could not be reset. Try again.",
};

export function ResetPasswordExperience() {
  const token = new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ResetError>(token === "" ? "token" : null);
  const [done, setDone] = useState(false);

  async function submit() {
    setSubmitting(true);
    setError(null);
    const result = await requestPasswordResetConfirm(token, password);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setPassword("");
    setDone(true);
  }

  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
      <Wordmark />
      <div className="w-full max-w-[440px]">
        {done ? <ResetComplete /> : (
          <ResetPasswordForm
            password={password}
            submitting={submitting}
            error={error}
            onPasswordChange={setPassword}
            onSubmit={() => {
              void submit();
            }}
          />
        )}
      </div>
    </div>
  );
}

function ResetPasswordForm({
  password,
  submitting,
  error,
  onPasswordChange,
  onSubmit,
}: {
  password: string;
  submitting: boolean;
  error: ResetError;
  onPasswordChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const id = useId();
  const passwordId = `${id}-password`;
  const errorId = `${id}-error`;
  const headingId = `${id}-heading`;
  const errorMessage = error ? ERROR_MESSAGES[error] : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (password === "") {
      onPasswordChange("");
      event.currentTarget.reportValidity();
      return;
    }
    onSubmit();
  }

  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader>
        <CardTitle as="h1" id={headingId} className="@sm:text-[28px]">
          Reset password
        </CardTitle>
        <CardDescription>Choose a new password for your account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          aria-labelledby={headingId}
          aria-busy={submitting}
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={passwordId}>New password</Label>
            <Input
              id={passwordId}
              type="password"
              name="new-password"
              autoComplete="new-password"
              required
              value={password}
              disabled={submitting}
              aria-invalid={error === "password" || undefined}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => onPasswordChange(event.target.value)}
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
                  <span>Resetting…</span>
                </>
              ) : (
                <span>Reset password</span>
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

function ResetComplete() {
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
          <CheckCircle2 aria-hidden="true" className="size-6" />
        </span>
        <CardTitle as="h1" className="@sm:text-[28px]">
          Password reset
        </CardTitle>
        <CardDescription className="text-base leading-relaxed">
          Your password has been reset. Sign in with the new password.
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

async function requestPasswordResetConfirm(
  token: string,
  password: string,
): Promise<{ outcome: "reset" } | { error: Exclude<ResetError, null> }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/password-reset/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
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
  if (body.outcome === "reset") {
    return { outcome: "reset" };
  }
  if (body.error === "token" || body.error === "password" || body.error === "rate") {
    return { error: body.error };
  }
  return { error: "unavailable" };
}
