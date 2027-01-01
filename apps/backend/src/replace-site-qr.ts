import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { createAccountToken, hashAccountToken } from "./account-token.js";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const viewRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const replaceRoles = ["BUSINESS_OWNER", "SUPERVISOR"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyVersion = 1;

export type PendingSiteQrReplacement = {
  id: string;
  siteId: string;
  labelNumber: number;
  token: string | null;
};

export type ListSiteQrReplacementsResult =
  | { outcome: "listed"; replacements: PendingSiteQrReplacement[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

export type StartSiteQrReplacementResult =
  | { outcome: "started"; replacementId: string; labelNumber: number; token: string }
  | { error: "session" | "forbidden" | "business" | "subscription" | "site" | "label" | "pending" };

export type FinishSiteQrReplacementResult =
  | { outcome: "confirmed" | "cancelled" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "replacement" | "confirmed" | "cancelled" };

type OpenedMembership = {
  businessId: string;
  userId: string;
  role: string;
};

/**
 * Pending site-code replacements the signed-in owner or assigned supervisor can see and print.
 * The replacement code stays on the new label.
 */
export async function listSiteQrReplacements(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListSiteQrReplacementsResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, viewRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListSiteQrReplacementsResult | null = null;
  const replacements = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.qRReplacement.findMany({
      where: {
        replacementStatus: "PENDING",
        newQRLabelId: { not: null },
        site: {
          businessId: opened.businessId,
          ...(opened.role === "SUPERVISOR" ? { supervisorId: opened.userId } : {}),
        },
      },
      select: {
        id: true,
        siteId: true,
        newQRLabel: { select: { labelNumber: true, publicToken: true } },
      },
      orderBy: [{ siteId: "asc" }, { id: "asc" }],
    });
    return rows.flatMap((row) =>
      row.newQRLabel === null
        ? []
        : [{
            id: row.id,
            siteId: row.siteId,
            labelNumber: row.newQRLabel.labelNumber,
            token: row.newQRLabel.publicToken,
          }],
    );
  });
  if (replacements === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", replacements };
}

/**
 * Start one replacement for the site's active code.
 * The current code stays active. The new code is pending and is printed on every copy.
 * A site can have one pending replacement.
 */
export async function startSiteQrReplacement(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  now?: Date;
}): Promise<StartSiteQrReplacementResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, replaceRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) {
    return { error: "site" };
  }
  const siteId = input.siteId;
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  let blocked: StartSiteQrReplacementResult | null = null;
  const started = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await lockBusiness(tx, opened.businessId);
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const site = await visibleSite(tx, opened, siteId);
    if (site === null) {
      blocked = { error: "site" };
      return null;
    }
    const active = await tx.qRLabel.findFirst({
      where: { siteId: site.id, labelStatus: "ACTIVE" },
      select: { id: true },
    });
    if (active === null) {
      blocked = { error: "label" };
      return null;
    }
    const pending = await tx.qRReplacement.findFirst({
      where: { siteId: site.id, replacementStatus: "PENDING" },
      select: { id: true },
    });
    if (pending !== null) {
      blocked = { error: "pending" };
      return null;
    }
    const latest = await tx.qRLabel.findFirst({
      where: { siteId: site.id },
      select: { labelNumber: true },
      orderBy: { labelNumber: "desc" },
    });
    const labelNumber = (latest?.labelNumber ?? 0) + 1;
    const replacement = await tx.qRReplacement.create({
      data: {
        siteId: site.id,
        oldQRLabelId: active.id,
        initiatedByUserId: opened.userId,
        initiatedAt: now,
        replacementStatus: "PENDING",
      },
      select: { id: true },
    });
    const label = await tx.qRLabel.create({
      data: {
        siteId: site.id,
        labelNumber,
        locationDescription: site.siteName,
        replacementId: replacement.id,
        labelStatus: "PENDING",
        tokenHash,
        publicToken: token,
        keyVersion,
      },
      select: { id: true },
    });
    await tx.qRReplacement.update({
      where: { id: replacement.id },
      data: { newQRLabelId: label.id },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "QRReplacement",
      entityId: replacement.id,
      action: "QR_REPLACEMENT_STARTED",
      afterData: {
        siteId: site.id,
        oldQRLabelId: active.id,
        newQRLabelId: label.id,
        replacementStatus: "PENDING",
      },
    });
    return { replacementId: replacement.id, labelNumber };
  });
  if (started === null) {
    return blocked ?? { error: "site" };
  }
  return { outcome: "started", replacementId: started.replacementId, labelNumber: started.labelNumber, token };
}

/**
 * Confirm a pending replacement.
 * The old code is retired before the new code is activated, in one transaction.
 */
export async function confirmSiteQrReplacement(input: {
  sessionId: unknown;
  membershipId: unknown;
  replacementId: unknown;
  now?: Date;
}): Promise<FinishSiteQrReplacementResult> {
  return finishReplacement(input, "confirm");
}

/**
 * Cancel a pending replacement.
 * The current code stays active, and the generated code stays unused.
 */
export async function cancelSiteQrReplacement(input: {
  sessionId: unknown;
  membershipId: unknown;
  replacementId: unknown;
  now?: Date;
}): Promise<FinishSiteQrReplacementResult> {
  return finishReplacement(input, "cancel");
}

async function finishReplacement(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    replacementId: unknown;
    now?: Date;
  },
  action: "confirm" | "cancel",
): Promise<FinishSiteQrReplacementResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, replaceRoles);
  if ("error" in opened) {
    return opened;
  }
  if (typeof input.replacementId !== "string" || !uuidPattern.test(input.replacementId)) {
    return { error: "replacement" };
  }
  const replacementId = input.replacementId;
  let blocked: FinishSiteQrReplacementResult | null = null;
  const finished = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await lockBusiness(tx, opened.businessId);
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const replacement = await tx.qRReplacement.findFirst({
      where: { id: replacementId },
      select: {
        id: true,
        siteId: true,
        oldQRLabelId: true,
        newQRLabelId: true,
        replacementStatus: true,
        site: { select: { businessId: true, status: true, supervisorId: true } },
      },
    });
    if (
      replacement === null ||
      replacement.site.businessId !== opened.businessId ||
      replacement.site.status === "INACTIVE" ||
      (opened.role === "SUPERVISOR" && replacement.site.supervisorId !== opened.userId) ||
      replacement.newQRLabelId === null
    ) {
      blocked = { error: "replacement" };
      return null;
    }
    if (replacement.replacementStatus === "CONFIRMED") {
      blocked = { error: "confirmed" };
      return null;
    }
    if (replacement.replacementStatus === "CANCELLED") {
      blocked = { error: "cancelled" };
      return null;
    }
    if (action === "cancel") {
      await tx.qRReplacement.update({
        where: { id: replacement.id },
        data: { replacementStatus: "CANCELLED" },
      });
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "QRReplacement",
        entityId: replacement.id,
        action: "QR_REPLACEMENT_CANCELLED",
        beforeData: {
          replacementStatus: "PENDING",
          oldLabelStatus: "ACTIVE",
          newLabelStatus: "PENDING",
        },
        afterData: {
          replacementStatus: "CANCELLED",
          oldLabelStatus: "ACTIVE",
          newLabelStatus: "PENDING",
        },
      });
      return "cancelled" as const;
    }
    const labels = await tx.qRLabel.findMany({
      where: { id: { in: [replacement.oldQRLabelId, replacement.newQRLabelId] } },
      select: { id: true, siteId: true, labelStatus: true },
    });
    const oldLabel = labels.find((label) => label.id === replacement.oldQRLabelId) ?? null;
    const newLabel = labels.find((label) => label.id === replacement.newQRLabelId) ?? null;
    if (
      oldLabel === null ||
      newLabel === null ||
      oldLabel.siteId !== replacement.siteId ||
      newLabel.siteId !== replacement.siteId ||
      oldLabel.labelStatus !== "ACTIVE" ||
      newLabel.labelStatus !== "PENDING"
    ) {
      blocked = { error: "replacement" };
      return null;
    }
    await tx.qRLabel.update({
      where: { id: oldLabel.id },
      data: { labelStatus: "RETIRED", retiredAt: now },
    });
    await tx.qRLabel.update({
      where: { id: newLabel.id },
      data: { labelStatus: "ACTIVE", activatedAt: now },
    });
    await tx.qRReplacement.update({
      where: { id: replacement.id },
      data: {
        replacementStatus: "CONFIRMED",
        confirmedByUserId: opened.userId,
        confirmedAt: now,
      },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "QRReplacement",
      entityId: replacement.id,
      action: "QR_REPLACEMENT_CONFIRMED",
      beforeData: {
        replacementStatus: "PENDING",
        oldLabelStatus: "ACTIVE",
        newLabelStatus: "PENDING",
      },
      afterData: {
        replacementStatus: "CONFIRMED",
        oldLabelStatus: "RETIRED",
        newLabelStatus: "ACTIVE",
      },
    });
    return "confirmed" as const;
  });
  if (finished === null) {
    return blocked ?? { error: "replacement" };
  }
  return { outcome: finished };
}

async function visibleSite(
  tx: Prisma.TransactionClient,
  opened: OpenedMembership,
  siteId: string,
): Promise<{ id: string; siteName: string } | null> {
  const site = await tx.site.findFirst({
    where: { id: siteId, businessId: opened.businessId },
    select: { id: true, siteName: true, status: true, supervisorId: true },
  });
  if (
    site === null ||
    site.status === "INACTIVE" ||
    (opened.role === "SUPERVISOR" && site.supervisorId !== opened.userId)
  ) {
    return null;
  }
  return { id: site.id, siteName: site.siteName };
}

function lockBusiness(tx: Prisma.TransactionClient, businessId: string): Promise<unknown> {
  return tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Business" WHERE id = ${businessId}::uuid FOR UPDATE
  `;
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
