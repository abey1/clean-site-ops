import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { createAccountToken, hashAccountToken } from "./account-token.js";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const siteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyVersion = 1;

export type ActiveSiteQr = {
  siteId: string;
  labelNumber: number;
  token: string | null;
};

export type ListSiteQrResult =
  | { outcome: "listed"; labels: ActiveSiteQr[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

export type RegisterSiteQrResult =
  | { outcome: "registered"; labelNumber: number; token: string }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "active" };

/**
 * Active site codes the signed-in owner or assigned supervisor can see and print.
 * The code stays on the label. The hash is not returned.
 */
export async function listSiteQrLabels(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListSiteQrResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListSiteQrResult | null = null;
  const labels = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.qRLabel.findMany({
      where: {
        labelStatus: "ACTIVE",
        site: {
          businessId: opened.businessId,
          ...(opened.role === "SUPERVISOR" ? { supervisorId: opened.userId } : {}),
        },
      },
      select: { siteId: true, labelNumber: true, publicToken: true },
      orderBy: [{ siteId: "asc" }, { labelNumber: "asc" }],
    });
    return rows.map((row) => ({
      siteId: row.siteId,
      labelNumber: row.labelNumber,
      token: row.publicToken,
    }));
  });
  if (labels === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", labels };
}

/**
 * Register one logical site code.
 * Printed copies share this one row and this one token.
 * A site can have one ACTIVE code. The code is stored so it can be printed again.
 */
export async function registerSiteQr(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  now?: Date;
}): Promise<RegisterSiteQrResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, siteRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) {
    return { error: "site" };
  }
  const siteId = input.siteId;
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  let blocked: RegisterSiteQrResult | null = null;
  const registered = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const site = await tx.site.findFirst({
      where: { id: siteId, businessId: opened.businessId },
      select: { id: true, siteName: true, status: true, supervisorId: true },
    });
    if (
      site === null ||
      site.status === "INACTIVE" ||
      (opened.role === "SUPERVISOR" && site.supervisorId !== opened.userId)
    ) {
      blocked = { error: "site" };
      return null;
    }
    const active = await tx.qRLabel.findFirst({
      where: { siteId: site.id, labelStatus: "ACTIVE" },
      select: { id: true },
    });
    if (active !== null) {
      blocked = { error: "active" };
      return null;
    }
    const latest = await tx.qRLabel.findFirst({
      where: { siteId: site.id },
      select: { labelNumber: true },
      orderBy: { labelNumber: "desc" },
    });
    const labelNumber = (latest?.labelNumber ?? 0) + 1;
    const saved = await tx.qRLabel.create({
      data: {
        siteId: site.id,
        labelNumber,
        locationDescription: site.siteName,
        labelStatus: "ACTIVE",
        activatedAt: now,
        tokenHash,
        publicToken: token,
        keyVersion,
      },
      select: { id: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "QRLabel",
      entityId: saved.id,
      action: "QR_LABEL_REGISTERED",
      afterData: {
        siteId: site.id,
        labelNumber,
        labelStatus: "ACTIVE",
      },
    });
    return labelNumber;
  });
  if (registered === null) {
    return blocked ?? { error: "site" };
  }
  return { outcome: "registered", labelNumber: registered, token };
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
  return entitlement.operationalAccess ? null : "subscription";
}
