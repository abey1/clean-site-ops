import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const alertVariants = cva(
  "grid w-full grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 rounded-md border px-3.5 py-3 text-sm leading-relaxed [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-border bg-surface-subtle text-foreground [&>svg]:text-muted-foreground",
        destructive:
          "border-destructive-soft-border bg-destructive-soft text-destructive-foreground [&>svg]:text-destructive",
        warning:
          "border-warning-soft-border bg-warning-soft text-warning-foreground [&>svg]:text-warning",
        info: "border-primary-soft-border bg-primary-soft text-primary-soft-foreground [&>svg]:text-primary",
        success:
          "border-success-soft-border bg-success-soft text-foreground [&>svg]:text-success",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Alert({
  className,
  variant,
  role = "alert",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role={role}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn("col-start-2 text-pretty", className)}
      {...props}
    />
  );
}

export { Alert, AlertDescription };
