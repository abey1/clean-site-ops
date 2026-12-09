import { useId } from "react";
import { ArrowLeft, ArrowRight, Building2, Info, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

import type { MembershipChoice, RoleSelectionProps } from "./types";

const NOTICE_MESSAGES: Record<NonNullable<MembershipChoice["notice"]>, string> = {
  "subscription-inactive":
    "Your business subscription is currently inactive. Please contact your business owner to restore access.",
  "owner-limited":
    "Operations are unavailable. You can open email verification and billing.",
  "business-inactive": "This business is not active.",
};

function getInitials(businessName: string) {
  return businessName
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase())
    .join("");
}

export function RoleSelection({
  memberships,
  onContinue,
  onBackToSignIn,
}: RoleSelectionProps) {
  const headingId = useId();

  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader>
        <CardTitle as="h1" id={headingId} className="@sm:text-[28px]">
          Choose a business
        </CardTitle>
        <CardDescription>Select the business and role you want to use.</CardDescription>
      </CardHeader>

      <CardContent>
        <ul aria-labelledby={headingId} className="flex flex-col gap-3">
          {memberships.map((membership) => (
            <li key={membership.id}>
              <MembershipCard membership={membership} onContinue={onContinue} />
            </li>
          ))}
        </ul>
      </CardContent>

      <CardFooter className="gap-4">
        <Separator />
        <Button
          variant="ghost"
          className="w-full @sm:w-auto @sm:self-start"
          onClick={onBackToSignIn}
        >
          <ArrowLeft aria-hidden="true" />
          <span>Back to sign in</span>
        </Button>
      </CardFooter>
    </Card>
  );
}

type MembershipCardProps = {
  membership: MembershipChoice;
  onContinue: RoleSelectionProps["onContinue"];
};

function MembershipCard({ membership, onContinue }: MembershipCardProps) {
  const { id, businessName, role, selectable, notice } = membership;
  const nameId = useId();
  const initials = getInitials(businessName);
  const isBlocked =
    notice === "subscription-inactive" || notice === "business-inactive";

  return (
    <article
      aria-labelledby={nameId}
      className={cn(
        "@container/membership flex flex-col gap-3 rounded-xl border p-4 transition-colors",
        isBlocked
          ? "border-warning-soft-border bg-warning-soft"
          : "border-border bg-card",
      )}
    >
      <div className="flex flex-col gap-3 @sm/membership:flex-row @sm/membership:items-center @sm/membership:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold",
              isBlocked
                ? "bg-card text-warning-foreground"
                : "bg-primary-soft text-primary-soft-foreground",
            )}
          >
            {initials || <Building2 className="size-5" />}
          </span>

          <div className="flex min-w-0 flex-col gap-0.5">
            <h2
              id={nameId}
              className="text-[15px] leading-snug font-semibold break-words text-foreground"
            >
              {businessName}
            </h2>
            <p className="text-sm text-muted-foreground">{role}</p>
          </div>
        </div>

        {selectable ? (
          <Button
            size="sm"
            className="w-full @sm/membership:w-auto"
            onClick={() => onContinue(id)}
          >
            <span>
              Continue
              <span className="sr-only">
                {` with ${businessName} as ${role}`}
              </span>
            </span>
            <ArrowRight aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {notice ? <MembershipNotice notice={notice} /> : null}
    </article>
  );
}

function MembershipNotice({
  notice,
}: {
  notice: NonNullable<MembershipChoice["notice"]>;
}) {
  const isBlocked =
    notice === "subscription-inactive" || notice === "business-inactive";
  const Icon = isBlocked ? Lock : Info;

  return (
    <p
      className={cn(
        "flex items-start gap-2 text-sm leading-relaxed text-pretty",
        isBlocked
          ? "text-warning-foreground"
          : "rounded-md border border-primary-soft-border bg-primary-soft px-3 py-2 text-primary-soft-foreground",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "mt-0.5 size-4 shrink-0",
          isBlocked ? "text-warning" : "text-primary",
        )}
      />
      <span>{NOTICE_MESSAGES[notice]}</span>
    </p>
  );
}
