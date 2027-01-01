import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const faultRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FaultRecord = {
  id: string;
  equipmentName: string;
  siteName: string;
  faultTitle: string;
  description: string;
  status: "PENDING" | "DONE";
  severity: string | null;
  reportedByUserId: string;
  reportedByName: string;
  resolutionNotes: string | null;
};

export type ListedFaults =
  | { outcome: "listed"; faults: FaultRecord[] }
  | { error: "session" | "forbidden" | "subscription" | "business" };

export type CompletedFault =
  | { outcome: "completed"; faultId: string }
  | { error: "session" | "forbidden" | "missing" | "notes" | "closed" | "subscription" | "business" };

/**
 * The owner sees every fault in the business. An assigned supervisor sees faults for their sites.
 * Finished faults stay in the list.
 */
export async function listEquipmentFaults(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListedFaults> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, faultRoles);
  if ("error" in opened) return opened;
  let blocked: ListedFaults | null = null;
  const faults = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    return tx.equipmentFault.findMany({
      where: {
        equipment: {
          businessId: opened.businessId,
          ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
        },
      },
      orderBy: [{ reportedAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        faultTitle: true,
        description: true,
        status: true,
        severity: true,
        reportedByUserId: true,
        reportedBy: { select: { name: true } },
        resolutionNotes: true,
        equipment: { select: { equipmentName: true, site: { select: { siteName: true } } } },
      },
    });
  });
  if (faults === null) return blocked ?? { error: "business" };
  return {
    outcome: "listed",
    faults: faults.map((fault) => ({
      id: fault.id,
      equipmentName: fault.equipment.equipmentName,
      siteName: fault.equipment.site.siteName,
      faultTitle: fault.faultTitle,
      description: fault.description,
      status: fault.status,
      severity: fault.severity,
      reportedByUserId: fault.reportedByUserId,
      reportedByName: fault.reportedBy.name,
      resolutionNotes: fault.resolutionNotes,
    })),
  };
}

/**
 * Mark one fault done with completion notes, the actor, and the time.
 * A finished fault is left as it was.
 */
export async function completeEquipmentFault(input: {
  sessionId: unknown;
  membershipId: unknown;
  faultId: unknown;
  notes: unknown;
  now?: Date;
}): Promise<CompletedFault> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, faultRoles);
  if ("error" in opened) return opened;
  if (typeof input.faultId !== "string" || !uuidPattern.test(input.faultId)) return { error: "missing" };
  const faultId = input.faultId;
  const notes = bounded(input.notes, 4000);
  if (notes === null) return { error: "notes" };
  let blocked: CompletedFault | null = null;
  const completed = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const current = await tx.equipmentFault.findFirst({
      where: {
        id: faultId,
        equipment: {
          businessId: opened.businessId,
          ...(opened.role === "SUPERVISOR" ? { site: { supervisorId: opened.userId } } : {}),
        },
      },
      select: { id: true, status: true, resolutionNotes: true },
    });
    if (current === null) {
      blocked = { error: "missing" };
      return null;
    }
    if (current.status === "DONE") {
      blocked = { error: "closed" };
      return null;
    }
    await tx.equipmentFault.update({
      where: { id: current.id },
      data: {
        status: "DONE",
        resolutionNotes: notes,
        completedByUserId: opened.userId,
        completedAt: now,
      },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "EquipmentFault",
      entityId: current.id,
      action: "EQUIPMENT_FAULT_COMPLETED",
      reason: notes,
      beforeData: { status: current.status },
      afterData: { status: "DONE" },
    });
    return current.id;
  });
  if (completed === null) return blocked ?? { error: "missing" };
  return { outcome: "completed", faultId: completed };
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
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
