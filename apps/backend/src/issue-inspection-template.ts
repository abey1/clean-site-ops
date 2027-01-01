import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const templateRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type IssuedInspectionTemplate =
  | { outcome: "issued"; templateId: string; versionNumber: number }
  | { error: "session" | "forbidden" | "site" | "template" | "missing" | "active" | "subscription" | "business" };

/**
 * Save a new template version and its own checklist.
 * The previous version stays, and only the new version is active.
 */
export async function issueInspectionTemplate(input: {
  sessionId: unknown;
  membershipId: unknown;
  siteId: unknown;
  templateName: unknown;
  description?: unknown;
  items: unknown;
  now?: Date;
}): Promise<IssuedInspectionTemplate> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, templateRoles);
  if ("error" in opened) return opened;
  if (typeof input.siteId !== "string" || !uuidPattern.test(input.siteId)) return { error: "site" };
  const templateName = bounded(input.templateName, 160);
  const description = optional(input.description, 4000);
  const items = readItems(input.items);
  if (templateName === null || description === "invalid" || items === null) return { error: "template" };
  const siteId = input.siteId;
  let blocked: IssuedInspectionTemplate | null = null;
  let issued: { templateId: string; versionNumber: number } | null;
  try {
    issued = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const gate = await operationalGate(tx, opened.businessId);
      if (gate !== null) {
        blocked = { error: gate };
        return null;
      }
      const site = await tx.site.findFirst({
        where: { id: siteId, businessId: opened.businessId, status: "ACTIVE" },
        select: { id: true, supervisorId: true },
      });
      if (site === null || (opened.role === "SUPERVISOR" && site.supervisorId !== opened.userId)) {
        blocked = { error: "site" };
        return null;
      }
      const current = await tx.inspectionTemplate.findFirst({
        where: { siteId: site.id, isActive: true },
        select: { id: true, versionNumber: true },
      });
      if (current === null) {
        blocked = { error: "missing" };
        return null;
      }
      await tx.inspectionTemplate.update({
        where: { id: current.id },
        data: { isActive: false },
      });
      const created = await tx.inspectionTemplate.create({
        data: {
          templateName,
          description,
          isActive: true,
          siteId: site.id,
          versionNumber: current.versionNumber + 1,
          createdByUserId: opened.userId,
          items: {
            create: items.map((item, index) => ({
              itemLabel: item.itemLabel,
              expectedStandard: item.expectedStandard,
              sortOrder: index + 1,
            })),
          },
        },
        select: { id: true, versionNumber: true },
      });
      return { templateId: created.id, versionNumber: created.versionNumber };
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) return { error: "active" };
    throw error;
  }
  if (issued === null) return blocked ?? { error: "site" };
  return { outcome: "issued", templateId: issued.templateId, versionNumber: issued.versionNumber };
}

function readItems(value: unknown): Array<{ itemLabel: string; expectedStandard: string | null }> | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 40) return null;
  const items: Array<{ itemLabel: string; expectedStandard: string | null }> = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") return null;
    const record = entry as Record<string, unknown>;
    const itemLabel = bounded(record["itemLabel"], 200);
    const expectedStandard = optional(record["expectedStandard"], 4000);
    if (itemLabel === null || expectedStandard === "invalid") return null;
    items.push({ itemLabel, expectedStandard });
  }
  return items;
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
  return trimmed;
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
