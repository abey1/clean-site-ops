import { CheckCircle2, Hexagon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function CheckoutReturnExperience({ returned }: { returned: boolean }) {
  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
      <Wordmark />
      <div className="w-full max-w-[440px] px-4">
        <Card className="@sm:px-8 @sm:py-8">
          <CardHeader className="gap-4">
            <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
              <CheckCircle2 aria-hidden="true" className="size-6" />
            </span>
            <CardTitle as="h1" className="@sm:text-[28px]">
              {returned ? "Checkout returned" : "Checkout was not completed"}
            </CardTitle>
            <CardDescription className="text-base leading-relaxed">
              {returned
                ? "Your subscription is not active yet. Sign in to continue. Operations stay closed until the subscription is confirmed."
                : "Your account and business are still here. Sign in to continue checkout."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <a href="/" className={buttonVariants({ size: "lg", className: "w-full no-underline" })}>
              Sign in
            </a>
          </CardContent>
        </Card>
      </div>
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
