import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const receptionistRoles = ["RECEPTIONIST"] as const;

export type ApprovedSupplyRequest = {
  id: string;
  siteName: string;
  siteCode: string;
  requestedByName: string;
  approvedByName: string;
  submittedAt: string;
  approvedAt: string;
  status: "APPROVED";
  decisionNotes: string | null;
  lines: Array<{
    itemName: string;
    unitOfMeasure: string;
    requestedQuantity: string;
    approvedQuantity: string | null;
    lineNotes: string | null;
  }>;
};

export type ApprovedSupplyRequests =
  | {
      outcome: "listed";
      requests: ApprovedSupplyRequest[];
    }
  | { error: "session" | "forbidden" | "subscription" | "business" };

/**
 * Every approved supply request in the business. Pending requests stay hidden.
 * There is no office filter.
 */
export async function listApprovedSupplyRequests(input: {
  sessionId: unknown;
  membershipId: unknown;
  search?: unknown;
  siteName?: unknown;
  itemName?: unknown;
  approvedFrom?: unknown;
  approvedTo?: unknown;
  limit?: unknown;
  sort?: unknown;
  now?: Date;
}): Promise<ApprovedSupplyRequests> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, receptionistRoles);
  if ("error" in opened) return opened;
  const search = optionalText(input.search, 160);
  const siteName = optionalText(input.siteName, 160);
  const itemName = optionalText(input.itemName, 160);
  const approvedFrom = optionalDate(input.approvedFrom);
  const approvedTo = optionalDate(input.approvedTo);
  const limit = optionalLimit(input.limit);
  const sort = optionalSort(input.sort);
  let blocked: ApprovedSupplyRequests | null = null;
  const requests = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.supplyRequest.findMany({
      where: {
        businessId: opened.businessId,
        status: "APPROVED",
        ...(siteName === null ? {} : { site: { siteName: { equals: siteName, mode: "insensitive" } } }),
        ...(approvedFrom === null && approvedTo === null
          ? {}
          : {
              approvedAt: {
                ...(approvedFrom === null ? {} : { gte: approvedFrom }),
                ...(approvedTo === null ? {} : { lte: approvedTo }),
              },
            }),
        ...(itemName === null
          ? {}
          : { lines: { some: { supplyItem: { itemName: { contains: itemName, mode: "insensitive" } } } } }),
        ...(search === null
          ? {}
          : {
              OR: [
                { site: { siteName: { contains: search, mode: "insensitive" } } },
                { requestedBy: { name: { contains: search, mode: "insensitive" } } },
                { approvedBy: { name: { contains: search, mode: "insensitive" } } },
                { lines: { some: { supplyItem: { itemName: { contains: search, mode: "insensitive" } } } } },
              ],
            }),
      },
      orderBy: sort === "oldest"
        ? { approvedAt: "asc" }
        : sort === "site"
          ? [{ site: { siteName: "asc" } }, { approvedAt: "desc" }]
          : { approvedAt: "desc" },
      ...(limit === null ? {} : { take: limit }),
      select: approvedSelect,
    });
    return rows.map(mapApproved);
  });
  if (requests === null) return blocked ?? { error: "forbidden" };
  return { outcome: "listed", requests };
}

export const approvedSelect = {
  id: true,
  status: true,
  submittedAt: true,
  approvedAt: true,
  decisionNotes: true,
  site: { select: { siteName: true, siteCode: true } },
  requestedBy: { select: { name: true } },
  approvedBy: { select: { name: true } },
  lines: {
    orderBy: { createdAt: "asc" as const },
    select: {
      requestedQuantity: true,
      approvedQuantity: true,
      unitOfMeasureSnapshot: true,
      lineNotes: true,
      supplyItem: { select: { itemName: true } },
    },
  },
};

export function mapApproved(row: {
  id: string;
  submittedAt: Date;
  approvedAt: Date | null;
  decisionNotes: string | null;
  site: { siteName: string; siteCode: string };
  requestedBy: { name: string };
  approvedBy: { name: string } | null;
  lines: Array<{
    requestedQuantity: { toString(): string };
    approvedQuantity: { toString(): string } | null;
    unitOfMeasureSnapshot: string;
    lineNotes: string | null;
    supplyItem: { itemName: string };
  }>;
}): ApprovedSupplyRequest {
  return {
    id: row.id,
    siteName: row.site.siteName,
    siteCode: row.site.siteCode,
    requestedByName: row.requestedBy.name,
    approvedByName: row.approvedBy?.name ?? "",
    submittedAt: row.submittedAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString() ?? "",
    status: "APPROVED",
    decisionNotes: row.decisionNotes,
    lines: row.lines.map((line) => ({
      itemName: line.supplyItem.itemName,
      unitOfMeasure: line.unitOfMeasureSnapshot,
      requestedQuantity: line.requestedQuantity.toString(),
      approvedQuantity: line.approvedQuantity === null ? null : line.approvedQuantity.toString(),
      lineNotes: line.lineNotes,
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
  if (business === null || business.status !== "ACTIVE") return "business";
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    select: { status: true, plan: true },
  });
  const entitlement = subscription === null
    ? { operationalAccess: false }
    : evaluateSubscriptionEntitlement(subscription);
  return entitlement.operationalAccess ? null : "subscription";
}

function optionalText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
  return trimmed;
}

function optionalDate(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function optionalLimit(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) return null;
  return Math.min(value, 100);
}

function optionalSort(value: unknown): "newest" | "oldest" | "site" {
  if (value === "oldest" || value === "site") return value;
  return "newest";
}
