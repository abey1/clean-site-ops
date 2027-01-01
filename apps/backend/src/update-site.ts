import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SiteDraft = {
  siteCode: string;
  siteName: string;
  clientName: string | null;
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  siteContactName: string | null;
  siteContactEmail: string | null;
  phone: string | null;
  timezone: string;
  accessInstructions: string | null;
};

export type UpdateSiteResult =
  | { outcome: "updated" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "details" | "code" };

/**
 * Update address, contact, and site details for one site.
 * An owner can update any site in the signed-in business.
 * A supervisor can update a site assigned to that supervisor.
 * Status and the assigned supervisor stay unchanged.
 * The site change and its audit row commit together.
 */
export async function updateSite(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  siteCode: unknown;
  siteName: unknown;
  clientName?: unknown;
  addressLine1: unknown;
  addressLine2?: unknown;
  suburb: unknown;
  state: unknown;
  postcode: unknown;
  country: unknown;
  siteContactName?: unknown;
  siteContactEmail?: unknown;
  phone?: unknown;
  timezone: unknown;
  accessInstructions?: unknown;
  now?: Date;
}): Promise<UpdateSiteResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) {
    return { error: "site" };
  }
  const siteId = input.siteId;
  let blocked: UpdateSiteResult | null = null;
  try {
    const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
      `;
      const business = await tx.business.findUnique({
        where: { id: opened.businessId },
        select: { status: true },
      });
      if (business === null || business.status !== "ACTIVE") {
        blocked = { error: "business" };
        return null;
      }
      const subscription = await tx.subscription.findUnique({
        where: { businessId: opened.businessId },
        select: { status: true, plan: true },
      });
      const entitlement = subscription === null
        ? { operationalAccess: false }
        : evaluateSubscriptionEntitlement(subscription);
      if (!entitlement.operationalAccess) {
        blocked = { error: "subscription" };
        return null;
      }
      const current = await tx.site.findFirst({
        where: { id: siteId, businessId: opened.businessId },
        select: {
          id: true,
          supervisorId: true,
          status: true,
          siteCode: true,
          siteName: true,
          clientName: true,
          addressLine1: true,
          addressLine2: true,
          suburb: true,
          state: true,
          postcode: true,
          country: true,
          siteContactName: true,
          siteContactEmail: true,
          phone: true,
          timezone: true,
          accessInstructions: true,
        },
      });
      if (
        current === null ||
        (opened.role === "SUPERVISOR" && current.supervisorId !== opened.userId)
      ) {
        blocked = { error: "site" };
        return null;
      }
      const draft = readSite(input);
      if (draft === null) {
        blocked = { error: "details" };
        return null;
      }
      const duplicate = await tx.site.findFirst({
        where: {
          businessId: opened.businessId,
          id: { not: current.id },
          siteCode: { equals: draft.siteCode, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate !== null) {
        blocked = { error: "code" };
        return null;
      }
      await tx.site.update({
        where: { id: current.id },
        data: draft,
      });
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "Site",
        entityId: current.id,
        action: "SITE_UPDATED",
        beforeData: detailsOf(current),
        afterData: draft,
      });
      return current.id;
    });
    if (updated === null) {
      return blocked ?? { error: "business" };
    }
    return { outcome: "updated" };
  } catch (error) {
    if (isUniqueConflict(error)) {
      return { error: "code" };
    }
    throw error;
  }
}

function detailsOf(site: SiteDraft & { supervisorId?: string | null; status?: string }): SiteDraft {
  return {
    siteCode: site.siteCode,
    siteName: site.siteName,
    clientName: site.clientName,
    addressLine1: site.addressLine1,
    addressLine2: site.addressLine2,
    suburb: site.suburb,
    state: site.state,
    postcode: site.postcode,
    country: site.country,
    siteContactName: site.siteContactName,
    siteContactEmail: site.siteContactEmail,
    phone: site.phone,
    timezone: site.timezone,
    accessInstructions: site.accessInstructions,
  };
}

function readSite(input: {
  siteCode: unknown;
  siteName: unknown;
  clientName?: unknown;
  addressLine1: unknown;
  addressLine2?: unknown;
  suburb: unknown;
  state: unknown;
  postcode: unknown;
  country: unknown;
  siteContactName?: unknown;
  siteContactEmail?: unknown;
  phone?: unknown;
  timezone: unknown;
  accessInstructions?: unknown;
}): SiteDraft | null {
  const siteCode = text(input.siteCode, 40);
  const siteName = text(input.siteName, 160);
  const addressLine1 = text(input.addressLine1, 200);
  const suburb = text(input.suburb, 100);
  const state = text(input.state, 100);
  const postcode = text(input.postcode, 20);
  const country = text(input.country, 100);
  const timezone = timeZone(input.timezone);
  const clientName = optionalText(input.clientName, 160);
  const addressLine2 = optionalText(input.addressLine2, 200);
  const siteContactName = optionalText(input.siteContactName, 160);
  const phone = optionalText(input.phone, 30);
  const accessInstructions = optionalText(input.accessInstructions, 2000);
  const siteContactEmail = emailAddress(input.siteContactEmail);
  if (
    siteCode === null ||
    siteName === null ||
    addressLine1 === null ||
    suburb === null ||
    state === null ||
    postcode === null ||
    country === null ||
    timezone === null ||
    clientName === undefined ||
    addressLine2 === undefined ||
    siteContactName === undefined ||
    phone === undefined ||
    accessInstructions === undefined ||
    siteContactEmail === undefined
  ) {
    return null;
  }
  return {
    siteCode,
    siteName,
    clientName,
    addressLine1,
    addressLine2,
    suburb,
    state,
    postcode,
    country,
    siteContactName,
    siteContactEmail,
    phone,
    timezone,
    accessInstructions,
  };
}

function text(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > maxLength) {
    return null;
  }
  return trimmed;
}

function optionalText(value: unknown, maxLength: number): string | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    return undefined;
  }
  return trimmed === "" ? null : trimmed;
}

function emailAddress(value: unknown): string | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const email = value.trim().toLowerCase();
  if (email === "") {
    return null;
  }
  if (email.length > 254 || !email.includes("@") || email.includes(" ")) {
    return undefined;
  }
  return email;
}

function timeZone(value: unknown): string | null {
  const zone = text(value, 64);
  if (zone === null) {
    return null;
  }
  try {
    Intl.DateTimeFormat("en-AU", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
