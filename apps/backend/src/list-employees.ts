import {
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import { openInviteMembership } from "./open-invite-membership.js";

const employeeRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

const roleLabels = {
  BUSINESS_OWNER: "Owner",
  SUPERVISOR: "Supervisor",
  RECEPTIONIST: "Receptionist",
  CLEANER: "Cleaner",
} as const;

type RoleLabel = (typeof roleLabels)[keyof typeof roleLabels];

export type EmployeeProfile =
  | {
      kind: "cleaner";
      employeeNumber: string | null;
      employmentStatus: string;
      startDate: string | null;
      endDate: string | null;
      emergencyContactName: string | null;
      emergencyContactPhone: string | null;
      notes: string | null;
    }
  | {
      kind: "supervisor";
      employeeNumber: string | null;
      jobTitle: string | null;
      supervisorStatus: string;
      notes: string | null;
    }
  | {
      kind: "receptionist";
      employeeNumber: string | null;
      receptionLocation: string | null;
      notes: string | null;
    };

export type EmployeeRecord = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: RoleLabel;
  deactivated: boolean;
  canDeactivate: boolean;
  canRestore: boolean;
  canEditEmergencyContact: boolean;
  canChangeRole: boolean;
  profile: EmployeeProfile | null;
};

export type ListEmployeesResult =
  | { outcome: "listed"; employees: EmployeeRecord[] }
  | { error: "session" | "forbidden" | "business" | "subscription" };

type MembershipRow = {
  id: string;
  userId: string;
  role: keyof typeof roleLabels;
  deactivatedAt: Date | null;
};

/**
 * The owner sees every membership in the business.
 * A supervisor sees cleaners with a current shift assignment on a site they supervise.
 * Profiles are loaded only for those visible memberships.
 */
export async function listEmployees(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ListEmployeesResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, employeeRoles);
  if ("error" in opened) {
    return opened;
  }
  let blocked: ListEmployeesResult | null = null;
  const employees = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const gate = await operationalGate(tx, opened.businessId);
    if (gate !== null) {
      blocked = { error: gate };
      return null;
    }
    const memberships = opened.role === "BUSINESS_OWNER" || opened.role === "RECEPTIONIST"
      ? await tx.userRole.findMany({
          where: { businessId: opened.businessId },
          select: { id: true, userId: true, role: true, deactivatedAt: true },
        })
      : await assignedCleanerMemberships(tx, opened.businessId, opened.userId);
    return presentEmployees(tx, opened.businessId, memberships, opened.userId, opened.role);
  });
  if (employees === null) {
    return blocked ?? { error: "business" };
  }
  return { outcome: "listed", employees };
}

async function assignedCleanerMemberships(
  tx: Prisma.TransactionClient,
  businessId: string,
  supervisorUserId: string,
): Promise<MembershipRow[]> {
  const sites = await tx.site.findMany({
    where: { businessId, supervisorId: supervisorUserId },
    select: {
      shiftSchedules: {
        select: {
          siteAssignments: {
            where: { assignmentStatus: { in: ["ACTIVE", "PAUSED"] } },
            select: { cleanerUserId: true },
          },
        },
      },
    },
  });
  const cleanerIds = new Set<string>();
  for (const site of sites) {
    for (const schedule of site.shiftSchedules) {
      for (const assignment of schedule.siteAssignments) {
        cleanerIds.add(assignment.cleanerUserId);
      }
    }
  }
  if (cleanerIds.size === 0) {
    return [];
  }
  return tx.userRole.findMany({
    where: {
      businessId,
      role: "CLEANER",
      userId: { in: [...cleanerIds] },
    },
    select: { id: true, userId: true, role: true, deactivatedAt: true },
  });
}

async function presentEmployees(
  tx: Prisma.TransactionClient,
  businessId: string,
  memberships: MembershipRow[],
  viewerUserId: string,
  viewerRole: string,
): Promise<EmployeeRecord[]> {
  if (memberships.length === 0) {
    return [];
  }
  const userIds = [...new Set(memberships.map((membership) => membership.userId))];
  const users = await tx.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true, phone: true },
  });
  const people = new Map(users.map((user) => [user.id, user]));
  const cleanerIds = userIdsFor(memberships, "CLEANER");
  const supervisorIds = userIdsFor(memberships, "SUPERVISOR");
  const receptionistIds = userIdsFor(memberships, "RECEPTIONIST");
  const [cleaners, supervisors, receptionists] = await Promise.all([
    cleanerIds.length === 0
      ? []
      : tx.cleanerProfile.findMany({ where: { businessId, userId: { in: cleanerIds } } }),
    supervisorIds.length === 0
      ? []
      : tx.supervisorProfile.findMany({ where: { businessId, userId: { in: supervisorIds } } }),
    receptionistIds.length === 0
      ? []
      : tx.receptionistProfile.findMany({ where: { businessId, userId: { in: receptionistIds } } }),
  ]);
  const cleanerProfiles = new Map(cleaners.map((profile) => [profile.userId, profile]));
  const supervisorProfiles = new Map(supervisors.map((profile) => [profile.userId, profile]));
  const receptionistProfiles = new Map(receptionists.map((profile) => [profile.userId, profile]));
  const employees: EmployeeRecord[] = [];
  for (const membership of memberships) {
    const person = people.get(membership.userId);
    if (person === undefined) {
      continue;
    }
    employees.push({
      membershipId: membership.id,
      userId: membership.userId,
      name: person.name,
      email: person.email,
      phone: person.phone,
      role: roleLabels[membership.role],
      deactivated: membership.deactivatedAt !== null,
      canDeactivate:
        (viewerRole === "BUSINESS_OWNER" || viewerRole === "RECEPTIONIST") &&
        membership.userId !== viewerUserId &&
        membership.deactivatedAt === null,
      canRestore:
        (viewerRole === "BUSINESS_OWNER" || viewerRole === "RECEPTIONIST") &&
        membership.userId !== viewerUserId &&
        membership.deactivatedAt !== null &&
        membership.role !== "BUSINESS_OWNER",
      canEditEmergencyContact:
        (viewerRole === "BUSINESS_OWNER" || viewerRole === "RECEPTIONIST") && membership.role === "CLEANER",
      canChangeRole:
        (viewerRole === "BUSINESS_OWNER" || viewerRole === "RECEPTIONIST") &&
        membership.userId !== viewerUserId &&
        membership.deactivatedAt === null &&
        membership.role !== "BUSINESS_OWNER",
      profile: profileFor(membership, cleanerProfiles, supervisorProfiles, receptionistProfiles),
    });
  }
  employees.sort((left, right) => {
    const roleOrder = roleRank(left.role) - roleRank(right.role);
    if (roleOrder !== 0) return roleOrder;
    const nameOrder = left.name.localeCompare(right.name);
    if (nameOrder !== 0) return nameOrder;
    return left.membershipId.localeCompare(right.membershipId);
  });
  return employees;
}

function userIdsFor(memberships: MembershipRow[], role: MembershipRow["role"]): string[] {
  return [...new Set(memberships.filter((membership) => membership.role === role).map((membership) => membership.userId))];
}

function profileFor(
  membership: MembershipRow,
  cleaners: Map<string, Prisma.CleanerProfileGetPayload<{}>>,
  supervisors: Map<string, Prisma.SupervisorProfileGetPayload<{}>>,
  receptionists: Map<string, Prisma.ReceptionistProfileGetPayload<{}>>,
): EmployeeProfile | null {
  if (membership.role === "CLEANER") {
    const profile = cleaners.get(membership.userId);
    if (profile === undefined) return null;
    return {
      kind: "cleaner",
      employeeNumber: profile.employeeNumber,
      employmentStatus: profile.employmentStatus,
      startDate: dateOnly(profile.startDate),
      endDate: dateOnly(profile.endDate),
      emergencyContactName: profile.emergencyContactName,
      emergencyContactPhone: profile.emergencyContactPhone,
      notes: profile.notes,
    };
  }
  if (membership.role === "SUPERVISOR") {
    const profile = supervisors.get(membership.userId);
    if (profile === undefined) return null;
    return {
      kind: "supervisor",
      employeeNumber: profile.employeeNumber,
      jobTitle: profile.jobTitle,
      supervisorStatus: profile.supervisorStatus,
      notes: profile.notes,
    };
  }
  if (membership.role === "RECEPTIONIST") {
    const profile = receptionists.get(membership.userId);
    if (profile === undefined) return null;
    return {
      kind: "receptionist",
      employeeNumber: profile.employeeNumber,
      receptionLocation: profile.receptionLocation,
      notes: profile.notes,
    };
  }
  return null;
}

function dateOnly(value: Date | null): string | null {
  if (value === null) return null;
  return value.toISOString().slice(0, 10);
}

function roleRank(role: RoleLabel): number {
  if (role === "Owner") return 0;
  if (role === "Supervisor") return 1;
  if (role === "Receptionist") return 2;
  return 3;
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
