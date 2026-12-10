import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Loader2,
  LogOut,
  MailCheck,
  ShieldCheck,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

import type { SignedInSummaryProps } from "./types";

export function SignedInSummary({
  businessName,
  role,
  access,
  destinationNote,
  loggingOut,
  logoutError,
  onOpenDestination,
  onLogOut,
}: SignedInSummaryProps) {
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
          <CheckCircle2 aria-hidden="true" className="size-6" />
        </span>
        <CardTitle as="h1" className="@sm:text-[28px]">
          You are signed in
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface-subtle">
          <div className="flex flex-col gap-0.5 px-4 py-3 @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-4">
            <dt className="shrink-0 text-sm text-muted-foreground">Business:</dt>
            <dd className="min-w-0 text-[15px] font-semibold break-words text-foreground @xs:text-right">
              {businessName}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5 px-4 py-3 @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-4">
            <dt className="shrink-0 text-sm text-muted-foreground">Role:</dt>
            <dd className="text-[15px] font-semibold text-foreground @xs:text-right">
              {role}
            </dd>
          </div>
        </dl>

        {access === "operations" ? (
          <p
            role="status"
            className="flex items-center gap-2 text-sm font-medium text-success"
          >
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
            <span>You can use this business.</span>
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <Alert variant="warning" role="status">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>
                Operations are unavailable until the subscription is active.
              </AlertDescription>
            </Alert>
            <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => onOpenDestination("verification")}
              >
                <MailCheck aria-hidden="true" />
                <span>Email verification</span>
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => onOpenDestination("billing")}
              >
                <CreditCard aria-hidden="true" />
                <span>Billing</span>
              </Button>
            </div>
            {destinationNote ? (
              <p role="status" className="text-sm text-muted-foreground">
                {destinationNote}
              </p>
            ) : null}
          </div>
        )}
      </CardContent>

      <CardFooter className="gap-4">
        <Separator />
        {logoutError ? (
          <Alert variant="destructive" role="alert">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{logoutError}</AlertDescription>
          </Alert>
        ) : null}
        <Button
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          disabled={loggingOut}
          onClick={onLogOut}
        >
          {loggingOut ? (
            <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
          ) : (
            <LogOut aria-hidden="true" />
          )}
          <span>{loggingOut ? "Logging out…" : "Log out"}</span>
        </Button>
        <p role="status" aria-live="polite" className="sr-only">
          {loggingOut ? "Logging out…" : ""}
        </p>
      </CardFooter>
    </Card>
  );
}
