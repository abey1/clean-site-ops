import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";
import type { MembershipChoice } from "./types";

type SwitchError = "selection" | "session" | "unavailable";

const SWITCH_ERRORS: Record<SwitchError, string> = {
  selection: "That business cannot be used right now.",
  session: "This session cannot switch businesses. Sign in again.",
  unavailable: "The business could not be switched. Try again.",
};

const NOTICE_MESSAGES: Record<NonNullable<MembershipChoice["notice"]>, string> = {
  "subscription-inactive":
    "Your business subscription is currently inactive. Please contact your business owner to restore access.",
  "owner-limited": "Operations are unavailable. You can open email verification and billing.",
  "business-inactive": "This business is not active.",
};

export function MembershipSwitch({
  sessionId,
  membershipId,
  disabled = false,
  onSwitched,
}: {
  sessionId: string;
  membershipId: string;
  disabled?: boolean;
  onSwitched: (next: {
    membershipId: string;
    businessName: string;
    role: MembershipChoice["role"];
    access: "operations" | "owner-limited";
    businessInactive: boolean;
  }) => void;
}) {
  const [memberships, setMemberships] = useState<MembershipChoice[] | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<SwitchError | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestMemberships(sessionId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setMemberships([]);
        return;
      }
      setMemberships(result.memberships);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId]);

  if (memberships === null || memberships.length < 2) {
    return null;
  }

  async function useMembership(nextId: string) {
    if (disabled || switchingId !== null || nextId === membershipId) return;
    setSwitchingId(nextId);
    setError(null);
    const result = await requestSwitch(sessionId, nextId);
    setSwitchingId(null);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onSwitched({
      membershipId: result.membershipId,
      businessName: result.businessName,
      role: result.role,
      access: result.access,
      businessInactive: result.businessInactive,
    });
  }

  const errorMessage = error === null ? null : SWITCH_ERRORS[error];

  return (
    <section className="flex flex-col gap-2">
      <p className="text-sm font-medium text-foreground">Switch business</p>
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <ul className="flex flex-col gap-2">
        {memberships.map((membership) => {
          const current = membership.id === membershipId;
          return (
            <li
              key={membership.id}
              className="flex flex-col gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-3"
            >
              <span className="text-sm font-medium text-foreground">
                {membership.businessName}
                <span className="font-normal text-muted-foreground"> · {membership.role}</span>
                {current ? <span className="font-normal text-muted-foreground"> · Current</span> : null}
              </span>
              {membership.notice !== null && !current ? (
                <span className="text-sm text-muted-foreground">{NOTICE_MESSAGES[membership.notice]}</span>
              ) : null}
              {membership.selectable && !current ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full @sm:w-auto @sm:self-start"
                  disabled={disabled || switchingId !== null}
                  aria-label={`Use ${membership.businessName} as ${membership.role}`}
                  onClick={() => void useMembership(membership.id)}
                >
                  {switchingId === membership.id ? "Switching…" : "Use this role"}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function requestMemberships(
  sessionId: string,
): Promise<{ memberships: MembershipChoice[] } | { error: SwitchError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/session/memberships`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; memberships?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; memberships?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.memberships)) {
    const memberships: MembershipChoice[] = [];
    for (const item of body.memberships) {
      const membership = readMembership(item);
      if (membership !== null) memberships.push(membership);
    }
    return { memberships };
  }
  if (body.error === "session") return { error: "session" };
  return { error: "unavailable" };
}

async function requestSwitch(
  sessionId: string,
  membershipId: string,
): Promise<
  | {
      membershipId: string;
      businessName: string;
      role: MembershipChoice["role"];
      access: "operations" | "owner-limited";
      businessInactive: boolean;
    }
  | { error: SwitchError }
> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/session/switch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: {
    outcome?: unknown;
    sessionId?: unknown;
    membershipId?: unknown;
    businessName?: unknown;
    role?: unknown;
    access?: unknown;
    businessInactive?: unknown;
    error?: unknown;
  };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    return { error: "unavailable" };
  }
  if (
    body.outcome === "signed-in" &&
    body.sessionId === sessionId &&
    typeof body.membershipId === "string" &&
    typeof body.businessName === "string" &&
    isRole(body.role) &&
    (body.access === "operations" || body.access === "owner-limited")
  ) {
    return {
      membershipId: body.membershipId,
      businessName: body.businessName,
      role: body.role,
      access: body.access,
      businessInactive: body.businessInactive === true,
    };
  }
  if (body.error === "selection" || body.error === "session") return { error: body.error };
  return { error: "unavailable" };
}

function readMembership(value: unknown): MembershipChoice | null {
  if (value === null || typeof value !== "object") return null;
  const row = value as {
    id?: unknown;
    businessName?: unknown;
    role?: unknown;
    selectable?: unknown;
    notice?: unknown;
  };
  if (typeof row.id !== "string" || typeof row.businessName !== "string" || !isRole(row.role)) {
    return null;
  }
  const notice =
    row.notice === "subscription-inactive" ||
    row.notice === "owner-limited" ||
    row.notice === "business-inactive"
      ? row.notice
      : null;
  return {
    id: row.id,
    businessName: row.businessName,
    role: row.role,
    selectable: row.selectable === true,
    notice,
  };
}

function isRole(value: unknown): value is MembershipChoice["role"] {
  return value === "Owner" || value === "Supervisor" || value === "Receptionist" || value === "Cleaner";
}
