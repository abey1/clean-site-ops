import { shell } from "../../shell";
import type { MembershipChoice } from "./types";

const MEMBERSHIP_KEY = "cleaning-platform.membership";

export type RestoredMembership = {
  sessionId: string;
  membershipId: string;
  businessName: string;
  role: MembershipChoice["role"];
  access: "operations" | "owner-limited";
  businessInactive: boolean;
};

export type SessionRestore =
  | { outcome: "signed-in"; membership: RestoredMembership }
  | { outcome: "choose"; sessionId: string; memberships: MembershipChoice[] }
  | { outcome: "no-membership" }
  | { outcome: "signed-out" }
  | { outcome: "unavailable" };

export function rememberMembership(membershipId: string): void {
  sessionStorage.setItem(MEMBERSHIP_KEY, membershipId);
}

export function forgetMembership(): void {
  sessionStorage.removeItem(MEMBERSHIP_KEY);
}

/** Use the refresh cookie to reopen the last session without asking for the password again. */
export async function restoreSession(): Promise<SessionRestore> {
  const refreshed = await requestRefresh();
  if ("error" in refreshed) {
    return refreshed.error === "session" ? { outcome: "signed-out" } : { outcome: "unavailable" };
  }
  const listed = await requestMemberships(refreshed.sessionId);
  if ("error" in listed) {
    return listed.error === "session" ? { outcome: "signed-out" } : { outcome: "unavailable" };
  }
  if (listed.memberships.length === 0) {
    return { outcome: "no-membership" };
  }
  const selectable = listed.memberships.filter((membership) => membership.selectable);
  const remembered = sessionStorage.getItem(MEMBERSHIP_KEY);
  const preferred =
    selectable.find((membership) => membership.id === remembered) ??
    (selectable.length === 1 ? selectable[0] : undefined);
  if (preferred !== undefined) {
    const switched = await requestSwitch(refreshed.sessionId, preferred.id);
    if ("error" in switched) {
      return { outcome: "choose", sessionId: refreshed.sessionId, memberships: listed.memberships };
    }
    return { outcome: "signed-in", membership: { sessionId: refreshed.sessionId, ...switched } };
  }
  return { outcome: "choose", sessionId: refreshed.sessionId, memberships: listed.memberships };
}

export async function requestSwitch(
  sessionId: string,
  membershipId: string,
): Promise<Omit<RestoredMembership, "sessionId"> | { error: "selection" | "session" | "unavailable" }> {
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

async function requestRefresh(): Promise<{ sessionId: string } | { error: "session" | "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/session/refresh`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    return { error: "unavailable" };
  }
  if (response.status === 401) return { error: "session" };
  let body: { sessionId?: unknown };
  try {
    body = (await response.json()) as { sessionId?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (response.ok && typeof body.sessionId === "string" && body.sessionId !== "") {
    return { sessionId: body.sessionId };
  }
  return { error: "unavailable" };
}

async function requestMemberships(
  sessionId: string,
): Promise<{ memberships: MembershipChoice[] } | { error: "session" | "unavailable" }> {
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
