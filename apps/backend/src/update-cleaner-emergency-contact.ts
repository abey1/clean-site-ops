import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ownerRole = ["BUSINESS_OWNER", "RECEPTIONIST"] as const;

export type UpdateCleanerEmergencyContactResult =
  | { outcome: "updated" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "role" | "contact" };

/**
 * The owner updates the emergency contact on one cleaner profile in this business.
 * Employee number, employment status, dates, and the role stay unchanged.
 */
export async function updateCleanerEmergencyContact(input: {
  sessionId: unknown;
  membershipId: unknown;
  roleId: unknown;
  emergencyContactName: unknown;
  emergencyContactPhone: unknown;
  now?: Date;
}): Promise<UpdateCleanerEmergencyContactResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRole);
  if ("error" in opened) {
    return opened;
  }
  const roleId = roleIdentity(input.roleId);
  if (roleId === null) {
    return { error: "role" };
  }
  const name = contactName(input.emergencyContactName);
  const phone = contactPhone(input.emergencyContactPhone);
  if (name === undefined || phone === undefined) {
    return { error: "contact" };
  }
  let blocked: UpdateCleanerEmergencyContactResult | null = null;
  const updated = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return false;
    }
    const current = await tx.$queryRaw<Array<{ id: string; userId: string; role: string }>>`
      SELECT id, "userId", role::text AS role
      FROM "UserRole"
      WHERE id = ${roleId}::uuid AND "businessId" = ${opened.businessId}::uuid
      FOR UPDATE
    `;
    const membership = current[0];
    if (membership === undefined || membership.role !== "CLEANER") {
      blocked = { error: "role" };
      return false;
    }
    const profile = await tx.cleanerProfile.findUnique({
      where: { businessId_userId: { businessId: opened.businessId, userId: membership.userId } },
      select: {
        employeeNumber: true,
        employmentStatus: true,
        startDate: true,
        endDate: true,
        emergencyContactName: true,
        emergencyContactPhone: true,
      },
    });
    if (profile === null) {
      blocked = { error: "role" };
      return false;
    }
    const marked = await tx.cleanerProfile.updateMany({
      where: { businessId: opened.businessId, userId: membership.userId },
      data: { emergencyContactName: name, emergencyContactPhone: phone },
    });
    if (marked.count !== 1) {
      throw new Error("The emergency contact could not be saved.");
    }
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "CleanerProfile",
      entityId: membership.userId,
      action: "CLEANER_EMERGENCY_CONTACT_UPDATED",
      beforeData: {
        emergencyContactName: profile.emergencyContactName,
        emergencyContactPhone: profile.emergencyContactPhone,
      },
      afterData: {
        emergencyContactName: name,
        emergencyContactPhone: phone,
      },
    });
    return true;
  });
  if (!updated) {
    return blocked ?? { error: "role" };
  }
  return { outcome: "updated" };
}

function roleIdentity(value: unknown): string | null {
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    return null;
  }
  return value;
}

function contactName(value: unknown): string | null | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.trim();
  if (name.length > 160) return undefined;
  return name === "" ? null : name;
}

function contactPhone(value: unknown): string | null | undefined {
  if (typeof value !== "string") return undefined;
  const phone = value.trim();
  if (phone.length > 30) return undefined;
  return phone === "" ? null : phone;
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
