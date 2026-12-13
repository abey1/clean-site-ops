import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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

type AccountKind = "new" | "existing" | "unverified";
type InviteRole = "Cleaner" | "Supervisor" | "Receptionist";
type AcceptError = "invitation" | "name" | "password" | "unverified" | "role" | "account" | "unavailable";

type Preview =
  | { outcome: "ready"; businessName: string; role: InviteRole; email: string; account: AccountKind }
  | { error: AcceptError };

const ERROR_MESSAGES: Record<AcceptError, string> = {
  invitation: "This invitation is not valid.",
  name: "Enter your name.",
  password: "The password is not correct.",
  unverified: "Verify your email before accepting this invitation.",
  role: "You already have this role.",
  account: "This account cannot accept the invitation.",
  unavailable: "The invitation could not be accepted. Try again.",
};

export function AcceptInvitation() {
  const token = new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
  const [preview, setPreview] = useState<Preview | null>(token === "" ? { error: "invitation" } : null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AcceptError | null>(token === "" ? "invitation" : null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (token === "") return;
    let cancelled = false;
    void requestPreview(token).then((result) => {
      if (cancelled) return;
      setPreview(result);
      if ("error" in result) {
        setError(result.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || preview === null || "error" in preview) return;
    if (preview.account === "new" && name.trim() === "") {
      setError("name");
      return;
    }
    if (password === "") {
      setError("password");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await requestAcceptance(token, name, password);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setPassword("");
    setName("");
    setDone(true);
  }

  if (done) {
    return (
      <InvitationFrame>
        <Accepted />
      </InvitationFrame>
    );
  }

  const ready = preview !== null && !("error" in preview) ? preview : null;
  const message =
    error === null ? null : error === "password" && password === "" ? "Enter a password." : ERROR_MESSAGES[error];

  return (
    <InvitationFrame>
      <Card className="@sm:px-8 @sm:py-8">
        <CardHeader>
          <CardTitle as="h1" className="@sm:text-[28px]">
            Accept invitation
          </CardTitle>
          <CardDescription>
            {ready === null
              ? "Checking the invitation."
              : `${ready.role} at ${ready.businessName}. The invitation is for ${ready.email}.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {ready === null && error === null ? (
            <p role="status" className="text-sm text-muted-foreground">
              Checking the invitation…
            </p>
          ) : null}
          {ready?.account === "unverified" ? (
            <div className="flex flex-col gap-4">
              <Alert variant="warning">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{ERROR_MESSAGES.unverified}</AlertDescription>
              </Alert>
              <a href="/" className={buttonVariants({ size: "lg", className: "w-full no-underline" })}>
                Sign in
              </a>
            </div>
          ) : null}
          {ready !== null && ready.account !== "unverified" ? (
            <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5" aria-busy={submitting}>
              {ready.account === "new" ? (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="invitation-name">Your name</Label>
                  <Input
                    id="invitation-name"
                    name="name"
                    autoComplete="name"
                    value={name}
                    disabled={submitting}
                    aria-invalid={error === "name" || undefined}
                    onChange={(event) => {
                      setName(event.target.value);
                      setError(null);
                    }}
                  />
                </div>
              ) : null}
              <div className="flex flex-col gap-2">
                <Label htmlFor="invitation-password">
                  {ready.account === "new" ? "Password" : "Current password"}
                </Label>
                <Input
                  id="invitation-password"
                  type="password"
                  name={ready.account === "new" ? "new-password" : "current-password"}
                  autoComplete={ready.account === "new" ? "new-password" : "current-password"}
                  value={password}
                  disabled={submitting}
                  aria-invalid={error === "password" || undefined}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                />
              </div>
              {message !== null ? (
                <Alert variant="destructive" role="alert">
                  <AlertCircle aria-hidden="true" />
                  <AlertDescription>{message}</AlertDescription>
                </Alert>
              ) : null}
              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
                <span>{submitting ? "Accepting…" : "Accept invitation"}</span>
              </Button>
            </form>
          ) : null}
          {ready === null && message !== null ? (
            <div className="flex flex-col gap-4">
              <Alert variant="destructive" role="alert">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{message}</AlertDescription>
              </Alert>
              <a href="/" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full no-underline" })}>
                Back to sign in
              </a>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </InvitationFrame>
  );
}

function Accepted() {
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
          <CheckCircle2 aria-hidden="true" className="size-6" />
        </span>
        <CardTitle as="h1" className="@sm:text-[28px]">
          Invitation accepted
        </CardTitle>
        <CardDescription className="text-base leading-relaxed">
          You can sign in with this role.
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

function InvitationFrame({ children }: { children: ReactNode }) {
  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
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
      <div className="w-full max-w-[440px]">{children}</div>
    </div>
  );
}

async function requestPreview(token: string): Promise<Preview> {
  const result = await requestInvitation("/invitation/preview", { token });
  if ("error" in result) {
    return result;
  }
  if (result.outcome === "ready") {
    return result;
  }
  return { error: "unavailable" };
}

async function requestAcceptance(
  token: string,
  name: string,
  password: string,
): Promise<{ outcome: "accepted" } | { error: AcceptError }> {
  const result = await requestInvitation("/invitation/accept", { token, name, password });
  if ("outcome" in result && result.outcome === "ready") {
    return { error: "unavailable" };
  }
  return result;
}

async function requestInvitation(
  path: string,
  body: { token: string; name?: string; password?: string },
): Promise<Preview | { outcome: "accepted" } | { error: AcceptError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; error?: unknown; businessName?: unknown; role?: unknown; email?: unknown; account?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "accepted") {
    return { outcome: "accepted" };
  }
  if (
    payload.outcome === "ready" &&
    typeof payload.businessName === "string" &&
    (payload.role === "Cleaner" || payload.role === "Supervisor" || payload.role === "Receptionist") &&
    typeof payload.email === "string" &&
    (payload.account === "new" || payload.account === "existing" || payload.account === "unverified")
  ) {
    return {
      outcome: "ready",
      businessName: payload.businessName,
      role: payload.role,
      email: payload.email,
      account: payload.account,
    };
  }
  if (
    payload.error === "invitation" ||
    payload.error === "name" ||
    payload.error === "password" ||
    payload.error === "unverified" ||
    payload.error === "role" ||
    payload.error === "account"
  ) {
    return { error: payload.error };
  }
  return { error: "unavailable" };
}
