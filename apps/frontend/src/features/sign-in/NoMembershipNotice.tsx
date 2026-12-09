import { ArrowLeft, UserRoundX } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import type { NoMembershipNoticeProps } from "./types";

export function NoMembershipNotice({ onBackToSignIn }: NoMembershipNoticeProps) {
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-warning-soft-border bg-warning-soft text-warning">
          <UserRoundX aria-hidden="true" className="size-6" />
        </span>
        <div className="flex flex-col gap-2">
          <CardTitle as="h1" className="@sm:text-[28px]">
            No active membership
          </CardTitle>
          <CardDescription className="text-base leading-relaxed">
            You currently have no active business membership. Please contact a
            business administrator to receive an employee invitation before
            accessing the platform.
          </CardDescription>
        </div>
      </CardHeader>

      <CardFooter>
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={onBackToSignIn}
        >
          <ArrowLeft aria-hidden="true" />
          <span>Back to sign in</span>
        </Button>
      </CardFooter>
    </Card>
  );
}
