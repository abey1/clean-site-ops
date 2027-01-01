import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

const siteStatuses = ["DRAFT", "ACTIVE", "INACTIVE"] as const;

type SiteStatus = (typeof siteStatuses)[number];

export type SiteRecord = {
  id: string;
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
  status: SiteStatus;
  supervisorName: string | null;
};

export type ListSitesResult =
  | { outcome: "listed"; sites: SiteRecord[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

/**
 * The owner sees every site in the signed-in business.
 * A supervisor sees sites assigned to that supervisor only.
 * A receptionist or cleaner cannot view the list.
 */
export async function listSites(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListSitesResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListSitesResult | null = null;
  const sites = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.site.findMany({
      where: opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST"
        ? { businessId: opened.businessId }
        : { businessId: opened.businessId, supervisorId: opened.userId },
      orderBy: [{ siteName: "asc" }, { siteCode: "asc" }],
      select: {
        id: true,
        siteCode: true,
        siteName: true,
        addressLine1: true,
        addressLine2: true,
        clientName: true,
        suburb: true,
        state: true,
        postcode: true,
        country: true,
        siteContactName: true,
        siteContactEmail: true,
        phone: true,
        timezone: true,
        accessInstructions: true,
        status: true,
        supervisor: { select: { name: true } },
      },
    });
  });
  if (sites === null) {
    return blocked ?? { error: "business" };
  }
  return {
    outcome: "listed",
    sites: sites.map((site) => ({
      id: site.id,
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
      status: site.status,
      supervisorName: site.supervisor?.name ?? null,
    })),
  };
}

async function operationalGate(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<"business" | "subscription" | null> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { status: true },
  });
  if (business === null || business.status !== "ACTIVE") {
    return "business";
  }
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false }
    : evaluateSubscriptionEntitlement(subscription);
  if (!entitlement.operationalAccess) {
    return "subscription";
  }
  return null;
}
