import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "@/shell";

const planCodes = ["BASIC", "BUSINESS", "PROFESSIONAL"] as const;

type PlanCode = (typeof planCodes)[number];

type PublicPlan = {
  plan: PlanCode;
  productName: string;
  currency: string;
  unitAmount: number;
  interval: string;
};

type LoadState =
  | { status: "loading" }
  | { status: "unavailable" }
  | {
      status: "ready";
      plans: PublicPlan[];
      current: PlanCode;
      subscriptionStatus: string;
      currentPeriodEnd: string | null;
    };

export function ConfirmPlan({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selected, setSelected] = useState<PlanCode | null>(null);
  const [saving, setSaving] = useState(false);
  const [startingCheckout, setStartingCheckout] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadConfirmation(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      setState(result);
      if (result.status === "ready") {
        setSelected(result.current);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, membershipId, sessionId]);

  async function confirm() {
    if (selected === null || saving || state.status !== "ready") return;
    setSaving(true);
    setMessage(null);
    const result = await requestPlanConfirm(sessionId, membershipId, selected);
    setSaving(false);
    if ("error" in result) {
      setMessage(
        result.error === "plan"
          ? "Choose Basic, Business, or Professional."
          : "The plan could not be saved. Try again.",
      );
      return;
    }
    setState({ ...state, current: result.plan });
    setMessage("Your plan is confirmed.");
    setCheckoutError(null);
  }

  async function openCheckout() {
    if (state.status !== "ready" || selected !== state.current || startingCheckout) return;
    setStartingCheckout(true);
    setCheckoutError(null);
    const result = await requestCheckout(sessionId, membershipId);
    if ("error" in result) {
      setStartingCheckout(false);
      setCheckoutError("Checkout could not be started. Try again.");
      return;
    }
    window.location.assign(result.url);
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Confirm plan</h2>
      {state.status === "loading" ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
          Loading plans…
        </p>
      ) : null}
      {state.status === "unavailable" ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>The plans could not be loaded. Try again.</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((current) => current + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {state.status === "ready" ? (
        <div className="flex flex-col gap-3">
          <SubscriptionDetails
            plan={state.current}
            status={state.subscriptionStatus}
            currentPeriodEnd={state.currentPeriodEnd}
          />
          {state.plans.map((plan) => {
            const isSelected = selected === plan.plan;
            const isCurrent = state.current === plan.plan;
            return (
              <button
                key={plan.plan}
                type="button"
                aria-pressed={isSelected}
                className={
                  isSelected
                    ? "flex flex-col items-start gap-1 rounded-xl border border-primary bg-card px-4 py-3 text-left"
                    : "flex flex-col items-start gap-1 rounded-xl border border-border bg-card px-4 py-3 text-left"
                }
                onClick={() => {
                  setSelected(plan.plan);
                  setMessage(null);
                }}
              >
                <span className="text-sm font-semibold">{plan.plan}</span>
                <span className="text-sm text-muted-foreground">{plan.productName}</span>
                <span className="text-base font-semibold">
                  {formatAmount(plan.currency, plan.unitAmount)}
                </span>
                <span className="text-sm text-muted-foreground">{priceCaption(plan.interval)}</span>
                {isCurrent ? <span className="text-sm font-medium text-primary">Current plan</span> : null}
              </button>
            );
          })}
          {message !== null ? (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          ) : null}
          <Button type="button" disabled={saving || startingCheckout || selected === null} onClick={() => void confirm()}>
            {saving ? "Saving…" : "Confirm plan"}
          </Button>
          {selected !== null && selected === state.current ? (
            <Button
              type="button"
              variant="outline"
              disabled={saving || startingCheckout}
              onClick={() => void openCheckout()}
            >
              {startingCheckout ? "Opening checkout…" : "Continue to checkout"}
            </Button>
          ) : null}
          {checkoutError !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {checkoutError}
            </p>
          ) : null}
          <UpdateBillingButton
            sessionId={sessionId}
            membershipId={membershipId}
            disabled={saving || startingCheckout}
          />
          <ViewInvoicesButton
            sessionId={sessionId}
            membershipId={membershipId}
            disabled={saving || startingCheckout}
          />
        </div>
      ) : null}
    </div>
  );
}

async function loadConfirmation(sessionId: string, membershipId: string): Promise<LoadState> {
  try {
    const [plansResponse, subscriptionResponse] = await Promise.all([
      fetch(`${shell.apiBaseUrl}/plans`),
      fetch(
        `${shell.apiBaseUrl}/subscription?${new URLSearchParams({ sessionId, membershipId }).toString()}`,
      ),
    ]);
    if (!plansResponse.ok || !subscriptionResponse.ok) return { status: "unavailable" };
    const plans = readPlans(await plansResponse.json());
    const subscription = readSubscription(await subscriptionResponse.json());
    if (plans === null || subscription === null) return { status: "unavailable" };
    return {
      status: "ready",
      plans,
      current: subscription.plan,
      subscriptionStatus: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd,
    };
  } catch {
    return { status: "unavailable" };
  }
}

async function requestPlanConfirm(
  sessionId: string,
  membershipId: string,
  plan: PlanCode,
): Promise<{ plan: PlanCode } | { error: "plan" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/subscription/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, plan }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; plan?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; plan?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "confirmed" && isPlanCode(body.plan)) {
    return { plan: body.plan };
  }
  if (body.error === "plan") return { error: "plan" };
  return { error: "unavailable" };
}

async function requestCheckout(
  sessionId: string,
  membershipId: string,
): Promise<{ url: string } | { error: "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/subscription/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; url?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; url?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (
    body.outcome === "started" &&
    typeof body.url === "string" &&
    body.url.startsWith("https://checkout.stripe.com/")
  ) {
    return { url: body.url };
  }
  return { error: "unavailable" };
}

export function SubscriptionSummary({
  sessionId,
  membershipId,
}: {
  sessionId: string;
  membershipId: string;
}) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "unavailable" }
    | { status: "ready"; plan: PlanCode; subscriptionStatus: string; currentPeriodEnd: string | null }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void loadSubscription(sessionId, membershipId).then((result) => {
      if (!cancelled) setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [membershipId, sessionId]);

  if (state.status === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        Loading subscription…
      </p>
    );
  }
  if (state.status === "unavailable") {
    return <p role="status" className="text-sm text-muted-foreground">Subscription details could not be loaded.</p>;
  }
  return (
    <SubscriptionDetails
      plan={state.plan}
      status={state.subscriptionStatus}
      currentPeriodEnd={state.currentPeriodEnd}
    />
  );
}

export function SubscriptionDetails({
  plan,
  status,
  currentPeriodEnd,
}: {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
}) {
  return (
    <section aria-label="Subscription" className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">Subscription</h2>
      <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface-subtle">
        <Detail label="Plan" value={planLabel(plan)} />
        <Detail label="Status" value={statusLabel(status)} />
        <Detail label="Period end" value={periodLabel(currentPeriodEnd)} />
      </dl>
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-4 py-3 @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-4">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-[15px] font-semibold break-words text-foreground @xs:text-right">{value}</dd>
    </div>
  );
}

function planLabel(plan: string): string {
  if (plan === "BASIC") return "Basic";
  if (plan === "BUSINESS") return "Business";
  if (plan === "PROFESSIONAL") return "Professional";
  return plan;
}

function statusLabel(status: string): string {
  if (status === "incomplete") return "Incomplete";
  if (status === "active") return "Active";
  if (status === "past_due") return "Past due";
  if (status === "canceled") return "Canceled";
  if (status === "unpaid") return "Unpaid";
  return status;
}

function periodLabel(currentPeriodEnd: string | null): string {
  if (currentPeriodEnd === null) return "No billing period yet";
  const parsed = new Date(currentPeriodEnd);
  if (Number.isNaN(parsed.getTime())) return "No billing period yet";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

async function loadSubscription(
  sessionId: string,
  membershipId: string,
): Promise<
  | { status: "unavailable" }
  | { status: "ready"; plan: PlanCode; subscriptionStatus: string; currentPeriodEnd: string | null }
> {
  try {
    const response = await fetch(
      `${shell.apiBaseUrl}/subscription?${new URLSearchParams({ sessionId, membershipId }).toString()}`,
    );
    if (!response.ok) return { status: "unavailable" };
    const subscription = readSubscription(await response.json());
    if (subscription === null) return { status: "unavailable" };
    return {
      status: "ready",
      plan: subscription.plan,
      subscriptionStatus: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd,
    };
  } catch {
    return { status: "unavailable" };
  }
}

function readSubscription(
  body: unknown,
): { plan: PlanCode; status: string; currentPeriodEnd: string | null } | null {
  if (body === null || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if (!isPlanCode(record["plan"])) return null;
  if (typeof record["status"] !== "string" || record["status"].trim() === "") return null;
  if (record["currentPeriodEnd"] !== null && typeof record["currentPeriodEnd"] !== "string") return null;
  return {
    plan: record["plan"],
    status: record["status"],
    currentPeriodEnd: record["currentPeriodEnd"],
  };
}

function readPlans(body: unknown): PublicPlan[] | null {
  if (body === null || typeof body !== "object" || !("plans" in body)) return null;
  const plans = body.plans;
  if (!Array.isArray(plans) || plans.length !== planCodes.length) return null;
  const parsed: PublicPlan[] = [];
  for (let index = 0; index < planCodes.length; index += 1) {
    const expected = planCodes[index];
    if (expected === undefined) return null;
    const plan = readPlan(plans[index], expected);
    if (plan === null) return null;
    parsed.push(plan);
  }
  return parsed;
}

function readPlan(value: unknown, expected: PlanCode): PublicPlan | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record["plan"] !== expected) return null;
  if (typeof record["productName"] !== "string" || record["productName"].trim() === "") return null;
  if (typeof record["currency"] !== "string" || record["currency"].trim() === "") return null;
  if (typeof record["interval"] !== "string" || record["interval"].trim() === "") return null;
  if (typeof record["unitAmount"] !== "number" || !Number.isInteger(record["unitAmount"])) return null;
  if (record["unitAmount"] < 0) return null;
  return {
    plan: expected,
    productName: record["productName"],
    currency: record["currency"],
    unitAmount: record["unitAmount"],
    interval: record["interval"],
  };
}

function isPlanCode(value: unknown): value is PlanCode {
  return value === "BASIC" || value === "BUSINESS" || value === "PROFESSIONAL";
}

export function UpdateBillingButton({
  sessionId,
  membershipId,
  disabled = false,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
}) {
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function openPortal() {
    if (opening) return;
    setOpening(true);
    setMessage(null);
    const result = await requestPortal(sessionId, membershipId);
    if ("error" in result) {
      setOpening(false);
      setMessage(
        result.error === "subscription"
          ? "Continue to checkout before updating billing details."
          : "Billing details could not be opened. Try again.",
      );
      return;
    }
    window.location.assign(result.url);
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={disabled || opening}
        onClick={() => void openPortal()}
      >
        {opening ? "Opening billing…" : "Update billing"}
      </Button>
      {message !== null ? (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function ViewInvoicesButton({
  sessionId,
  membershipId,
  disabled = false,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
}) {
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function openInvoices() {
    if (opening) return;
    setOpening(true);
    setMessage(null);
    const result = await requestPortal(sessionId, membershipId);
    if ("error" in result) {
      setOpening(false);
      setMessage(
        result.error === "subscription"
          ? "Invoices are available after checkout."
          : "Invoices could not be opened. Try again.",
      );
      return;
    }
    window.location.assign(result.url);
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={disabled || opening}
        onClick={() => void openInvoices()}
      >
        {opening ? "Opening invoices…" : "View invoices"}
      </Button>
      <p className="text-sm text-muted-foreground">Invoice history stays in Stripe.</p>
      {message !== null ? (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
    </div>
  );
}

async function requestPortal(
  sessionId: string,
  membershipId: string,
): Promise<{ url: string } | { error: "subscription" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/subscription/portal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; url?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; url?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (
    body.outcome === "started" &&
    typeof body.url === "string" &&
    body.url.startsWith("https://billing.stripe.com/")
  ) {
    return { url: body.url };
  }
  if (body.error === "subscription") return { error: "subscription" };
  return { error: "unavailable" };
}

function formatAmount(currency: string, unitAmount: number): string {
  try {
    return new Intl.NumberFormat("en-AU", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(unitAmount / 100);
  } catch {
    return `${(unitAmount / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

function priceCaption(interval: string): string {
  if (interval === "month") return "per month, before GST";
  return `per ${interval}, before GST`;
}
