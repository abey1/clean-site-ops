import { useEffect, useState } from "react";
import { AlertCircle, Hexagon, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { shell } from "../../shell";

const planCodes = ["BASIC", "BUSINESS", "PROFESSIONAL"] as const;

type PlanCode = (typeof planCodes)[number];

type PublicPlan = {
  plan: PlanCode;
  productName: string;
  currency: string;
  unitAmount: number;
  interval: string;
};

type PlansState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; plans: PublicPlan[] };

export function PlansExperience() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PlansState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void loadPlans().then((result) => {
      if (cancelled) return;
      setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
      <Wordmark />
      <div className="flex w-full max-w-5xl flex-col gap-6 px-4">
        <div className="flex flex-col gap-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight @sm:text-[28px]">Plans</h1>
          <p className="text-sm text-muted-foreground">
            These are the plans for a cleaning business. Prices are shown before GST.
          </p>
        </div>
        <PlansBody
          state={state}
          onRetry={() => {
            setState({ status: "loading" });
            setAttempt((current) => current + 1);
          }}
        />
        <a href="/" className="text-center text-sm font-medium text-primary">
          Sign in
        </a>
      </div>
    </div>
  );
}

function PlansBody({ state, onRetry }: { state: PlansState; onRetry: () => void }) {
  if (state.status === "loading") {
    return (
      <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        Loading plans…
      </p>
    );
  }
  if (state.status === "unavailable") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The plans could not be loaded. Try again.</AlertDescription>
        </Alert>
        <Button type="button" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-4 @md:grid-cols-3">
      {state.plans.map((plan) => (
        <Card key={plan.plan}>
          <CardHeader>
            <CardTitle as="h2">{plan.plan}</CardTitle>
            <CardDescription>{plan.productName}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <p className="text-2xl font-semibold tracking-tight">
                {formatAmount(plan.currency, plan.unitAmount)}
              </p>
              <p className="text-sm text-muted-foreground">{priceCaption(plan.interval)}</p>
            </div>
            <a
              href={`/register?plan=${plan.plan}`}
              className={buttonVariants({ size: "lg", className: "w-full" })}
            >
              Register
            </a>
          </CardContent>
        </Card>
      ))}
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

async function loadPlans(): Promise<PlansState> {
  try {
    const response = await fetch(`${shell.apiBaseUrl}/plans`);
    if (!response.ok) return { status: "unavailable" };
    const body: unknown = await response.json();
    const plans = readPlans(body);
    if (plans === null) return { status: "unavailable" };
    return { status: "ready", plans };
  } catch {
    return { status: "unavailable" };
  }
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
