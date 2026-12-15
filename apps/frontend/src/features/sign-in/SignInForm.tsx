import { useId, type FormEvent } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { z } from "zod";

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

import type { SignInFormProps } from "./types";

const ERROR_MESSAGES: Record<NonNullable<SignInFormProps["error"]>, string> = {
  credentials: "The email or password is not correct.",
  account: "This account cannot sign in.",
};

// Presentation-level checks only: presence and email syntax. Credential
// correctness and account eligibility are decided by the backend.
const signInInputSchema = z.object({
  email: z.string().trim().min(1).pipe(z.email()),
  password: z.string().min(1),
});

export function SignInForm({
  email,
  password,
  submitting,
  error,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: SignInFormProps) {
  const id = useId();
  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const errorId = `${id}-error`;
  const headingId = `${id}-heading`;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const form = event.currentTarget;
    const result = signInInputSchema.safeParse({ email, password });
    if (!result.success || !form.checkValidity()) {
      form.reportValidity();
      return;
    }

    onSubmit();
  }

  const errorMessage = error ? ERROR_MESSAGES[error] : null;
  const describedBy = errorMessage ? errorId : undefined;

  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader>
        <CardTitle as="h1" id={headingId} className="@sm:text-[28px]">
          Sign in
        </CardTitle>
        <CardDescription>Welcome back to your workspace.</CardDescription>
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
              aria-invalid={error === "credentials" || undefined}
              aria-describedby={describedBy}
              onChange={(event) => onEmailChange(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor={passwordId}>Password</Label>
              <a href="/forgot-password" className="text-sm font-medium text-primary">
                Forgot password
              </a>
            </div>
            <Input
              id={passwordId}
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              disabled={submitting}
              aria-invalid={error === "credentials" || undefined}
              aria-describedby={describedBy}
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

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2
                    aria-hidden="true"
                    className="motion-safe:animate-spin"
                  />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight aria-hidden="true" />
                </>
              )}
            </Button>
            <a href="/plans" className="text-center text-sm font-medium text-primary">
              View plans
            </a>
          </div>

          <p role="status" aria-live="polite" className="sr-only">
            {submitting ? "Signing in…" : ""}
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
