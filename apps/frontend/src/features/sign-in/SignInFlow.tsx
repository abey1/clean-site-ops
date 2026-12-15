import { Hexagon } from "lucide-react";

import { cn } from "@/lib/utils";

import { NoMembershipNotice } from "./NoMembershipNotice";
import { RoleSelection } from "./RoleSelection";
import { SignedInSummary } from "./SignedInSummary";
import { SignInForm } from "./SignInForm";
import type { SignInFlowProps } from "./types";

export function SignInFlow(props: SignInFlowProps) {
  if (props.view === "signed-in") {
    return (
      <div className="min-h-dvh w-full">
        <SignedInSummary {...props.signedIn} />
      </div>
    );
  }
  const isWide = props.view === "role-selection";

  return (
    <div className="@container flex w-full flex-col items-center gap-6 py-8 font-sans text-foreground @sm:gap-8 @sm:py-12">
      <Wordmark />
      <div className={cn("w-full", isWide ? "max-w-[520px]" : "max-w-[440px]")}>
        <SignInScreen {...props} />
      </div>
    </div>
  );
}

function SignInScreen(props: SignInFlowProps) {
  switch (props.view) {
    case "restoring":
      return <p className="text-sm text-muted-foreground">Checking your session.</p>;
    case "sign-in":
      return <SignInForm {...props.signIn} />;
    case "no-membership":
      return <NoMembershipNotice {...props.noMembership} />;
    case "role-selection":
      return <RoleSelection {...props.roleSelection} />;
    case "signed-in":
      return <SignedInSummary {...props.signedIn} />;
  }
}

// Temporary presentation-only wordmark; not an approved logo.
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
        CleanProf
      </span>
    </div>
  );
}
