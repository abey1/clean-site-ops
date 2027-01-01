import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const siteStatuses = ["DRAFT", "ACTIVE"] as const;

type SiteStatus = (typeof siteStatuses)[number];

type SiteDraft = {
  siteCode: string;
  siteName: string;
  addressLine1: string;
  addressLine2: string | null;
  suburb: string;
  state: string;
  postcode: string;
  country: string;
  timezone: string;
  status: SiteStatus;
};

export type CreateSiteResult =
  | { outcome: "created"; siteId: string }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "code" | "supervisor" };

/**
 * Create a site in the signed-in membership's business.
 * An owner, receptionist, or supervisor can create it. A cleaner cannot.
 * An owner or receptionist leaves the supervisor empty. A supervisor is assigned to the site they create,
 * so it appears on their site list. The supervisor identity comes from the session.
 * The site and its audit rows commit together.
 */
export async function createSite(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteCode: unknown;
  siteName: unknown;
  addressLine1: unknown;
  addressLine2?: unknown;
  suburb: unknown;
  state: unknown;
  postcode: unknown;
  country: unknown;
  timezone: unknown;
  status: unknown;
  supervisorUserId?: unknown;
  now?: Date;
}): Promise<CreateSiteResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (opened.role === "SUPERVISOR" && suppliedOtherSupervisor(input.supervisorUserId, opened.userId)) {
    return { error: "forbidden" };
  }
  const site = readSite(input);
  if (site === null) {
    return { error: "site" };
  }
  let blocked: CreateSiteResult | null = null;
  try {
    const siteId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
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
      const duplicate = await tx.site.findFirst({
        where: {
          businessId: opened.businessId,
          siteCode: { equals: site.siteCode, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate !== null) {
        blocked = { error: "code" };
        return null;
      }
      const supervisorId = await supervisorForCreator(tx, opened.businessId, opened.userId, opened.role);
      if (supervisorId === "missing") {
        blocked = { error: "site" };
        return null;
      }
      const created = await tx.site.create({
        data: {
          businessId: opened.businessId,
          siteCode: site.siteCode,
          siteName: site.siteName,
          addressLine1: site.addressLine1,
          addressLine2: site.addressLine2,
          suburb: site.suburb,
          state: site.state,
          postcode: site.postcode,
          country: site.country,
          timezone: site.timezone,
          status: site.status,
          supervisorId,
          createdByUserId: opened.userId,
        },
        select: { id: true },
      });
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "Site",
        entityId: created.id,
        action: "SITE_CREATED",
        afterData: {
          siteCode: site.siteCode,
          siteName: site.siteName,
          addressLine1: site.addressLine1,
          addressLine2: site.addressLine2,
          suburb: site.suburb,
          state: site.state,
          postcode: site.postcode,
          country: site.country,
          timezone: site.timezone,
          status: site.status,
          supervisorId: supervisorId ?? "none",
        },
      });
      if (supervisorId !== null) {
        await appendAuditEvent(tx, {
          businessId: opened.businessId,
          actorUserId: opened.userId,
          entityType: "Site",
          entityId: created.id,
          action: "SITE_SUPERVISOR_SET",
          beforeData: { supervisorUserId: "none" },
          afterData: {
            supervisorUserId: supervisorId,
            previousSupervisorUserId: "none",
            actorRole: opened.role,
            assignmentKind: "automatic",
          },
        });
      }
      return created.id;
    });
    if (siteId === null) {
      return blocked ?? { error: "business" };
    }
    return { outcome: "created", siteId };
  } catch (error) {
    if (isUniqueConflict(error)) {
      return { error: "code" };
    }
    throw error;
  }
}

async function supervisorForCreator(
  tx: Prisma.TransactionClient,
  businessId: string,
  userId: string,
  role: string,
): Promise<string | null | "missing"> {
  if (role !== "SUPERVISOR") {
    return null;
  }
  const profile = await tx.supervisorProfile.findUnique({
    where: { businessId_userId: { businessId, userId } },
    select: { supervisorStatus: true },
  });
  if (profile === null || profile.supervisorStatus !== "ACTIVE") {
    return "missing";
  }
  return userId;
}

function suppliedOtherSupervisor(value: unknown, userId: string): boolean {
  if (value === undefined || value === null || value === "") {
    return false;
  }
  return typeof value !== "string" || value.toLowerCase() !== userId.toLowerCase();
}

function readSite(input: {
  siteCode: unknown;
  siteName: unknown;
  addressLine1: unknown;
  addressLine2?: unknown;
  suburb: unknown;
  state: unknown;
  postcode: unknown;
  country: unknown;
  timezone: unknown;
  status: unknown;
}): SiteDraft | null {
  const siteCode = text(input.siteCode, 40);
  const siteName = text(input.siteName, 160);
  const addressLine1 = text(input.addressLine1, 200);
  const suburb = text(input.suburb, 100);
  const state = text(input.state, 100);
  const postcode = text(input.postcode, 20);
  const country = text(input.country, 100);
  const timezone = timeZone(input.timezone);
  const status = siteStatuses.find((value) => value === input.status);
  if (
    siteCode === null ||
    siteName === null ||
    addressLine1 === null ||
    suburb === null ||
    state === null ||
    postcode === null ||
    country === null ||
    timezone === null ||
    status === undefined
  ) {
    return null;
  }
  const addressLine2 = optionalText(input.addressLine2, 200);
  if (addressLine2 === undefined) {
    return null;
  }
  return {
    siteCode,
    siteName,
    addressLine1,
    addressLine2,
    suburb,
    state,
    postcode,
    country,
    timezone,
    status,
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
