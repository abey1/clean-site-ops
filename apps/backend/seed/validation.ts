import { getPrismaClient } from "@cleaning-platform/database";

import { openBlobStore } from "../src/blob-store.js";
import { verifyPassword } from "../src/password.js";
import { SEED_PASSWORD } from "./config.js";
import { withSeedBusinessContext } from "./context.js";
import { BUSINESSES } from "./fixtures/businesses.js";
import { fixtureId } from "./ids.js";
import { storageIsLocalDevelopment } from "./safety.js";

export type ValidationReport = {
  ok: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
  coverage: Record<string, number>;
};

const PRESERVED_EMAILS = [
  "owner@example.com",
  "owner2@example.com",
  "supervisor@example.com",
  "supervisor2@example.com",
  "receptionist@example.com",
  "receptionist2@example.com",
  "cleaner@example.com",
  "cleaner2@example.com",
];

export async function validateSeed(): Promise<ValidationReport> {
  const prisma = getPrismaClient("app_api");
  const checks: ValidationReport["checks"] = [];
  const coverage: Record<string, number> = {};
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  for (const fixture of BUSINESSES) {
    const businessId = fixtureId(`business:${fixture.key}`);
    const summary = await withSeedBusinessContext(businessId, async (tx) => {
      const business = await tx.business.findUnique({
        where: { id: businessId },
        select: { id: true, nextAssetTagNumber: true, status: true },
      });
      const subscription = await tx.subscription.findUnique({ where: { businessId }, select: { status: true, plan: true, stripeCustomerId: true } });
      const roles = await tx.userRole.groupBy({ by: ["role"], where: { businessId, deactivatedAt: null }, _count: true });
      const sites = await tx.site.findMany({ where: { businessId }, select: { id: true, status: true, supervisorId: true, addressLine1: true, suburb: true, postcode: true } });
      const open = await tx.attendance.groupBy({
        by: ["cleanerUserId"],
        where: { attendanceStatus: "CHECKED_IN", site: { businessId } },
        _count: true,
      });
      const activeQr = await tx.qRLabel.groupBy({
        by: ["siteId"],
        where: { labelStatus: "ACTIVE", site: { businessId } },
        _count: true,
      });
      const equipment = await tx.equipment.findMany({ where: { businessId }, select: { id: true, assetTag: true } });
      const equipmentQr = await tx.equipmentQRLabel.count({ where: { equipment: { businessId } } });
      const templates = await tx.inspectionTemplate.groupBy({
        by: ["siteId"],
        where: { isActive: true, site: { businessId } },
        _count: true,
      });
      const attendance = await tx.attendance.count({ where: { site: { businessId } } });
      const assignments = await tx.siteAssignment.count({ where: { shiftSchedule: { site: { businessId } } } });
      const shifts = await tx.shiftSchedule.count({ where: { site: { businessId } } });
      const supplies = await tx.supplyItem.count({ where: { businessId } });
      const requests = await tx.supplyRequest.count({ where: { businessId } });
      const faults = await tx.equipmentFault.count({ where: { site: { businessId } } });
      const inspections = await tx.inspection.count({ where: { site: { businessId } } });
      const reports = await tx.publicReport.count({ where: { businessId } });
      const conversations = await tx.conversation.count({ where: { businessId } });
      const messages = await tx.message.count({ where: { conversation: { businessId } } });
      const notifications = await tx.notification.count({ where: { businessId } });
      const invitations = await tx.invitation.count({ where: { businessId } });
      const audits = await tx.auditEvent.count({ where: { businessId } });
      const attachments = await tx.attachment.findMany({
        where: { businessId, status: "AVAILABLE" },
        select: { storageKey: true, thumbnailStorageKey: true },
      });
      const lastCleanerId = fixtureId(`user:cleaner${fixture.cleanerStart + fixture.cleanerCount - 1}@example.com`);
      const lastCleanerAssignments = await tx.siteAssignment.count({
        where: { cleanerUserId: lastCleanerId, assignmentStatus: "ACTIVE", shiftSchedule: { site: { businessId } } },
      });
      return {
        business, subscription, roles, sites, open, activeQr, equipment, equipmentQr, templates,
        attendance, assignments, shifts, supplies, requests, faults, inspections, reports,
        conversations, messages, notifications, invitations, audits, attachments, lastCleanerAssignments,
      };
    });

    add(`${fixture.key} business`, summary.business !== null && summary.business.status === "ACTIVE", summary.business === null ? "missing" : summary.business.status);
    add(`${fixture.key} subscription`, summary.subscription?.status === "active" && summary.subscription.stripeCustomerId === null, summary.subscription?.status ?? "missing");
    const count = (role: string) => summary.roles.find((row) => row.role === role)?._count ?? 0;
    add(`${fixture.key} owner`, count("BUSINESS_OWNER") === 1, String(count("BUSINESS_OWNER")));
    add(`${fixture.key} receptionist`, count("RECEPTIONIST") === 1, String(count("RECEPTIONIST")));
    add(`${fixture.key} supervisors`, count("SUPERVISOR") === fixture.supervisors.length, String(count("SUPERVISOR")));
    add(`${fixture.key} cleaners`, count("CLEANER") === fixture.cleanerCount, String(count("CLEANER")));
    add(`${fixture.key} sites`, summary.sites.length === fixture.siteCount, String(summary.sites.length));
    add(`${fixture.key} addresses`, summary.sites.every((site) => site.addressLine1 !== "" && site.suburb !== "" && site.postcode !== ""), "complete");
    add(`${fixture.key} active supervisors`, summary.sites.filter((site) => site.status === "ACTIVE").every((site) => site.supervisorId !== null), "assigned");
    add(`${fixture.key} one open attendance`, summary.open.every((row) => row._count === 1), `${summary.open.length} open cleaners`);
    add(`${fixture.key} one active QR`, summary.activeQr.every((row) => row._count === 1) && summary.activeQr.length === fixture.activeSites, `${summary.activeQr.length} active QR sites`);
    add(`${fixture.key} equipment QR`, summary.equipment.length === summary.equipmentQr, `${summary.equipment.length}/${summary.equipmentQr}`);
    add(`${fixture.key} asset tags`, summary.business !== null && summary.business.nextAssetTagNumber === summary.equipment.length + 1, String(summary.business?.nextAssetTagNumber ?? "missing"));
    add(`${fixture.key} one active template`, summary.templates.every((row) => row._count === 1), `${summary.templates.length} sites`);
    add(`${fixture.key} unassigned cleaner`, summary.lastCleanerAssignments === 0, String(summary.lastCleanerAssignments));
    add(`${fixture.key} attendance`, summary.attendance >= fixture.attendanceTarget, String(summary.attendance));
    coverage[`${fixture.key}.sites`] = summary.sites.length;
    coverage[`${fixture.key}.attendance`] = summary.attendance;
    coverage[`${fixture.key}.assignments`] = summary.assignments;
    coverage[`${fixture.key}.shifts`] = summary.shifts;
    coverage[`${fixture.key}.supplies`] = summary.supplies;
    coverage[`${fixture.key}.requests`] = summary.requests;
    coverage[`${fixture.key}.equipment`] = summary.equipment.length;
    coverage[`${fixture.key}.faults`] = summary.faults;
    coverage[`${fixture.key}.inspections`] = summary.inspections;
    coverage[`${fixture.key}.reports`] = summary.reports;
    coverage[`${fixture.key}.conversations`] = summary.conversations;
    coverage[`${fixture.key}.messages`] = summary.messages;
    coverage[`${fixture.key}.notifications`] = summary.notifications;
    coverage[`${fixture.key}.invitations`] = summary.invitations;
    coverage[`${fixture.key}.audits`] = summary.audits;
    coverage[`${fixture.key}.attachments`] = summary.attachments.length;

    if (storageIsLocalDevelopment() && summary.attachments.length > 0) {
      const store = openBlobStore();
      let present = 0;
      for (const attachment of summary.attachments) {
        if (await store.read(attachment.storageKey) !== null) present += 1;
        if (attachment.thumbnailStorageKey !== null && await store.read(attachment.thumbnailStorageKey) !== null) present += 1;
      }
      add(`${fixture.key} attachment files`, present === summary.attachments.length * 2, `${present} files`);
    }
  }

  const emails = [
    ...BUSINESSES.flatMap((fixture) => [
      fixture.owner.email,
      fixture.receptionist.email,
      ...fixture.supervisors.map((supervisor) => supervisor.email),
      ...Array.from({ length: fixture.cleanerCount }, (_, index) => `cleaner${fixture.cleanerStart + index}@example.com`),
    ]),
  ];
  const users = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { email: true, passwordHash: true, accountStatus: true, name: true },
  });
  add("96 primary accounts", users.length === 96, String(users.length));
  add("unique emails", new Set(users.map((user) => user.email.toLowerCase())).size === users.length, String(users.length));
  add("primary passwords", users.every((user) => user.accountStatus === "ACTIVE" && verifyPassword(SEED_PASSWORD, user.passwordHash)), `${users.length} checked`);
  add("display names", users.every((user) => user.name !== user.email), "names are not emails");

  const preserved = await prisma.user.findMany({
    where: { email: { in: PRESERVED_EMAILS } },
    select: { email: true },
  });
  add("existing accounts preserved", preserved.length === PRESERVED_EMAILS.filter((email) => preserved.some((user) => user.email === email)).length && preserved.length >= 3, `${preserved.length} preserved accounts still present`);

  coverage.users = await prisma.user.count();
  coverage.notificationTypes = await prisma.notificationType.count();
  coverage.accountTokens = await prisma.accountToken.count();

  return { ok: checks.every((check) => check.ok), checks, coverage };
}
