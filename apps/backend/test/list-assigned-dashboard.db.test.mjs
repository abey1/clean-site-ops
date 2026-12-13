import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}
process.env.APP_ENV = "development";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { hashPassword } = await import("../dist/password.js");
const { listAssignedDashboard } = await import("../dist/list-business-dashboard.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt159-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("assigned dashboard", { concurrency: 1, timeout: 120000 }, () => {
  it("limits the operational panels to the supervisor's sites", async () => {
    const owner = await openBusiness("owner");
    const other = await openBusiness("other");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const riley = await addStaff(owner.businessId, "SUPERVISOR", "Riley Supervisor");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Cleo Cleaner");
    const site = await addSite(owner.businessId, owner.userId, "North Depot", sam.userId);
    const away = await addSite(owner.businessId, owner.userId, "South Depot", riley.userId);
    await recordOperations(owner, site.id, cleaner.userId);
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.publicReport.create({
      data: { businessId: owner.businessId, siteId: away.id, reportType: "CLEANING_ATTENTION", description: "The south lobby needs attention.", status: "RECEIVED" },
    }));
    const otherSite = await addSite(other.businessId, other.userId, "Other Depot", null);
    await withBusinessContext(verifiedBusinessId(other.businessId), (tx) => tx.publicReport.create({
      data: { businessId: other.businessId, siteId: otherSite.id, reportType: "CLEANING_ATTENTION", description: "The other lobby needs attention.", status: "RECEIVED" },
    }));

    const listed = await listAssignedDashboard({ sessionId: sam.sessionId, membershipId: sam.membershipId });
    assert.equal(listed.outcome, "listed");
    assert.deepEqual(listed.sites.map((row) => row.siteName), ["North Depot"]);
    assert.equal(listed.sites[0].checkedIn, 1);
    assert.equal(listed.sites[0].supplyOpen, 1);
    assert.equal(listed.sites[0].faultsOpen, 1);
    assert.equal(listed.sites[0].inspectionIssues, 1);
    assert.equal(listed.sites[0].publicReportsOpen, 1);
    assert.equal(listed.sites[0].qrLabel, "ACTIVE");
    assert.equal(listed.sites[0].qrReplacementPending, true);
    assert.equal(JSON.stringify(listed).includes("South Depot"), false);
    assert.equal(JSON.stringify(listed).includes("Other Depot"), false);
    assert.equal((await listAssignedDashboard({ sessionId: owner.sessionId, membershipId: owner.membershipId })).error, "forbidden");
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.subscription.update({ where: { businessId: owner.businessId }, data: { status: "past_due" } }));
    assert.equal((await listAssignedDashboard({ sessionId: sam.sessionId, membershipId: sam.membershipId })).error, "subscription");
  });
});

async function recordOperations(owner, siteId, cleanerUserId) {
  await withBusinessContext(verifiedBusinessId(owner.businessId), async (tx) => {
    const shift = await tx.shiftSchedule.create({
      data: { siteId, shiftName: "Morning", expectedDurationMinutes: 480, effectiveFrom: new Date("2026-12-01"), status: "ACTIVE", createdByUserId: owner.userId },
      select: { id: true },
    });
    const assignment = await tx.siteAssignment.create({
      data: { shiftScheduleId: shift.id, cleanerUserId, startDate: new Date("2026-12-01"), assignmentStatus: "ACTIVE", createdByUserId: owner.userId },
      select: { id: true },
    });
    await tx.attendance.create({
      data: {
        cleanerUserId,
        siteId,
        siteAssignmentId: assignment.id,
        shiftScheduleId: shift.id,
        checkedInAt: new Date("2026-12-14T23:00:00.000Z"),
        expectedDurationMinutes: 480,
        expectedFinishAt: new Date("2026-12-15T07:00:00.000Z"),
      },
    });
    await tx.supplyRequest.create({ data: { businessId: owner.businessId, siteId, requestedByUserId: owner.userId, status: "SUBMITTED" } });
    const equipment = await tx.equipment.create({
      data: { businessId: owner.businessId, siteId, equipmentName: "Vacuum", conditionStatus: "NEEDS_ATTENTION", createdByUserId: owner.userId },
      select: { id: true },
    });
    await tx.equipmentFault.create({
      data: { equipmentId: equipment.id, siteId, reportedByUserId: owner.userId, faultTitle: "Belt", description: "The belt is loose.", status: "PENDING" },
    });
    const label = await tx.qRLabel.create({
      data: { siteId, labelNumber: 1, locationDescription: "Front door", labelStatus: "ACTIVE", tokenHash: randomUUID(), keyVersion: 1 },
      select: { id: true },
    });
    await tx.qRReplacement.create({
      data: { siteId, oldQRLabelId: label.id, initiatedByUserId: owner.userId, replacementStatus: "PENDING" },
    });
    const template = await tx.inspectionTemplate.create({
      data: { templateName: "Daily", isActive: true, siteId, versionNumber: 1, createdByUserId: owner.userId },
      select: { id: true },
    });
    const item = await tx.inspectionTemplateItem.create({ data: { templateId: template.id, itemLabel: "Floors", sortOrder: 1 }, select: { id: true } });
    const inspection = await tx.inspection.create({
      data: { siteId, templateId: template.id, supervisorId: owner.userId, qrLabelId: label.id, scannedAt: new Date(), status: "IN_PROGRESS" },
      select: { id: true },
    });
    await tx.inspectionItemResult.create({
      data: { inspectionId: inspection.id, templateItemId: item.id, outcome: "NEEDS_ATTENTION", status: "OPEN" },
    });
    await tx.publicReport.create({
      data: { businessId: owner.businessId, siteId, reportType: "CLEANING_ATTENTION", description: "The lobby needs attention.", status: "RECEIVED" },
    });
  });
}

function addSite(businessId, createdByUserId, siteName, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId,
      siteCode: siteName.slice(0, 8).replace(" ", "-"),
      siteName,
      addressLine1: "10 North Street",
      suburb: "Adelaide",
      state: "SA",
      postcode: "5000",
      country: "Australia",
      timezone: "Australia/Adelaide",
      status: "ACTIVE",
      supervisorId,
      createdByUserId,
    },
    select: { id: true },
  }));
}

async function openBusiness(label) {
  const email = `qlt159-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan: "BUSINESS", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}

async function addStaff(businessId, role, name) {
  const email = `qlt159-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "SUPERVISOR") await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}

function subscriptionFor(email) {
  const output = adminValue(`SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`);
  const [id, businessId] = output.split("|");
  return { id, businessId };
}

function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}

function adminCleanup() {
  execFileSync("docker", ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"], {
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; sites uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt159-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    SELECT array_agg(id) INTO sites FROM "Site" WHERE "businessId" = ANY(businesses);
    IF sites IS NOT NULL THEN
      DELETE FROM "InspectionResponse" WHERE "inspectionItemResultId" IN (SELECT r.id FROM "InspectionItemResult" r JOIN "Inspection" i ON i.id = r."inspectionId" WHERE i."siteId" = ANY(sites));
      DELETE FROM "InspectionItemResult" WHERE "inspectionId" IN (SELECT id FROM "Inspection" WHERE "siteId" = ANY(sites));
      DELETE FROM "Inspection" WHERE "siteId" = ANY(sites);
      DELETE FROM "InspectionTemplateItem" WHERE "templateId" IN (SELECT id FROM "InspectionTemplate" WHERE "siteId" = ANY(sites));
      DELETE FROM "InspectionTemplate" WHERE "siteId" = ANY(sites);
      UPDATE "QRLabel" SET "replacementId" = NULL WHERE "siteId" = ANY(sites);
      DELETE FROM "QRReplacement" WHERE "siteId" = ANY(sites);
      DELETE FROM "QRLabel" WHERE "siteId" = ANY(sites);
      DELETE FROM "Attendance" WHERE "siteId" = ANY(sites);
      DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" = ANY(sites));
      DELETE FROM "ShiftSchedule" WHERE "siteId" = ANY(sites);
      DELETE FROM "SupplyRequestLine" WHERE "supplyRequestId" IN (SELECT id FROM "SupplyRequest" WHERE "siteId" = ANY(sites));
      DELETE FROM "SupplyRequest" WHERE "siteId" = ANY(sites);
      DELETE FROM "EquipmentFault" WHERE "siteId" = ANY(sites);
      DELETE FROM "EquipmentQRLabel" WHERE "equipmentId" IN (SELECT id FROM "Equipment" WHERE "siteId" = ANY(sites));
      DELETE FROM "Equipment" WHERE "siteId" = ANY(sites);
      DELETE FROM "PublicReport" WHERE "siteId" = ANY(sites);
      UPDATE "Site" SET "supervisorId" = NULL WHERE id = ANY(sites);
      DELETE FROM "Site" WHERE id = ANY(sites);
    END IF;
    UPDATE "Business" SET "logoFileId" = NULL WHERE id = ANY(businesses);
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  UPDATE "User" SET "createdByUserId" = NULL WHERE "createdByUserId" = ANY(ids) OR id = ANY(ids);
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
END $$;`,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function readEnvFile(filePath) {
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
