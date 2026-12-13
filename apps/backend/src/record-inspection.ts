import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const supervisorRoles = ["SUPERVISOR"] as const;
const outcomes = ["PASS", "NEEDS_ATTENTION", "NOT_APPLICABLE"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Outcome = (typeof outcomes)[number];

export type OpenInspectionItem = {
  templateItemId: string;
  itemLabel: string;
  expectedStandard: string | null;
  sortOrder: number;
};

export type OpenInspection = {
  inspectionId: string;
  siteName: string;
  templateName: string;
  versionNumber: number;
  items: OpenInspectionItem[];
};

export type ListedOpenInspections =
  | { outcome: "listed"; inspections: OpenInspection[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type RecordedInspection =
  | { outcome: "recorded"; inspectionId: string }
  | { error: "session" | "forbidden" | "missing" | "closed" | "result" | "subscription" | "business" };

/**
 * Inspections this supervisor has started and has not saved yet.
 * Each one carries the checklist from the template version it started with.
 */
export async function listOpenInspections(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedOpenInspections> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  let blocked: ListedOpenInspections | null = null;
  const inspections = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const rows = await tx.inspection.findMany({
      where: {
        supervisorId: opened.userId,
        status: "IN_PROGRESS",
        site: { businessId: opened.businessId, supervisorId: opened.userId },
      },
      select: {
        id: true,
        site: { select: { siteName: true } },
        template: {
          select: {
            templateName: true,
            versionNumber: true,
            items: {
              select: { id: true, itemLabel: true, expectedStandard: true, sortOrder: true },
              orderBy: { sortOrder: "asc" },
            },
          },
        },
      },
      orderBy: { startedAt: "desc" },
    });
    return rows.map((row) => ({
      inspectionId: row.id,
      siteName: row.site.siteName,
      templateName: row.template.templateName,
      versionNumber: row.template.versionNumber,
      items: row.template.items.map((item) => ({
        templateItemId: item.id,
        itemLabel: item.itemLabel,
        expectedStandard: item.expectedStandard,
        sortOrder: item.sortOrder,
      })),
    }));
  });
  if (inspections === null) return blocked ?? { error: "business" };
  return { outcome: "listed", inspections };
}

/**
 * Save one outcome for every item of the inspection's template version.
 * A later save is refused and does not change the saved outcomes.
 */
export async function recordInspection(input: {
  sessionId: unknown;
  membershipId: unknown;
  inspectionId: unknown;
  results: unknown;
  now?: Date;
}): Promise<RecordedInspection> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, supervisorRoles);
  if ("error" in opened) return opened;
  if (typeof input.inspectionId !== "string" || !uuidPattern.test(input.inspectionId)) return { error: "missing" };
  const results = readResults(input.results);
  if (results === null) return { error: "result" };
  const inspectionId = input.inspectionId;
  let blocked: RecordedInspection | null = null;
  const recorded = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Inspection" WHERE id = ${inspectionId}::uuid FOR UPDATE
    `;
    const inspection = await tx.inspection.findFirst({
      where: { id: inspectionId, site: { businessId: opened.businessId } },
      select: {
        id: true,
        status: true,
        supervisorId: true,
        templateId: true,
        site: { select: { supervisorId: true } },
        template: { select: { items: { select: { id: true } } } },
      },
    });
    if (inspection === null || inspection.supervisorId !== opened.userId || inspection.site.supervisorId !== opened.userId) {
      blocked = { error: "missing" };
      return null;
    }
    if (inspection.status !== "IN_PROGRESS") {
      blocked = { error: "closed" };
      return null;
    }
    const expected = new Set(inspection.template.items.map((item) => item.id));
    const received = new Set(results.map((result) => result.templateItemId));
    if (expected.size !== received.size || [...expected].some((id) => !received.has(id))) {
      blocked = { error: "result" };
      return null;
    }
    await tx.inspectionItemResult.createMany({
      data: results.map((result) => ({
        inspectionId: inspection.id,
        templateItemId: result.templateItemId,
        outcome: result.outcome,
        issueNotes: result.issueNotes,
        status: "OPEN" as const,
      })),
    });
    await tx.inspection.update({
      where: { id: inspection.id },
      data: { status: "SUBMITTED", submittedAt: now },
    });
    return inspection.id;
  });
  if (recorded === null) return blocked ?? { error: "missing" };
  return { outcome: "recorded", inspectionId: recorded };
}

function readResults(value: unknown): Array<{ templateItemId: string; outcome: Outcome; issueNotes: string | null }> | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 40) return null;
  const results: Array<{ templateItemId: string; outcome: Outcome; issueNotes: string | null }> = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") return null;
    const record = entry as Record<string, unknown>;
    if (typeof record["templateItemId"] !== "string" || !uuidPattern.test(record["templateItemId"])) return null;
    if (seen.has(record["templateItemId"])) return null;
    seen.add(record["templateItemId"]);
    if (!outcomes.includes(record["outcome"] as Outcome)) return null;
    const issueNotes = optional(record["issueNotes"], 4000);
    if (issueNotes === "invalid") return null;
    results.push({ templateItemId: record["templateItemId"], outcome: record["outcome"] as Outcome, issueNotes });
  }
  return results;
}

function optional(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > max) return "invalid";
  return trimmed;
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
