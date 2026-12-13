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
const { completeEquipmentFault, listEquipmentFaults } = await import("../dist/complete-equipment-fault.js");
const { hashPassword } = await import("../dist/password.js");
const { registerEquipment } = await import("../dist/register-equipment.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { reportEquipmentFault } = await import("../dist/report-equipment-fault.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";
const started = new Date("2020-01-01T00:00:00.000Z");

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'eqp118-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("complete equipment fault", { concurrency: 1, timeout: 120000 }, () => {
  it("marks a fault done and keeps the history", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const pat = await addStaff(owner.businessId, "SUPERVISOR", "Pat Supervisor");
    const kim = await addStaff(owner.businessId, "CLEANER", "Kim Cleaner");
    const north = await addSite(owner.businessId, owner.userId, sam.userId, "ND-118");
    await addAssignment(owner.businessId, north.id, kim.userId, owner.userId);
    const vacuum = await registerEquipment({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id, equipmentName: "Lobby vacuum",
    });
    assert.equal(vacuum.outcome, "registered");
    const reported = await reportEquipmentFault({
      sessionId: kim.sessionId, membershipId: kim.membershipId, equipmentId: vacuum.equipmentId,
      faultTitle: "Torn hose", description: "The hose is split",
    });
    assert.equal(reported.outcome, "reported");

    assert.equal((await completeEquipmentFault({
      sessionId: kim.sessionId, membershipId: kim.membershipId, faultId: reported.faultId, notes: "Replaced the hose",
    })).error, "forbidden");
    assert.equal((await completeEquipmentFault({
      sessionId: pat.sessionId, membershipId: pat.membershipId, faultId: reported.faultId, notes: "Replaced the hose",
    })).error, "missing");
    assert.equal((await completeEquipmentFault({
      sessionId: away.sessionId, membershipId: away.membershipId, faultId: reported.faultId, notes: "Replaced the hose",
    })).error, "missing");
    assert.equal((await completeEquipmentFault({
      sessionId: sam.sessionId, membershipId: sam.membershipId, faultId: reported.faultId, notes: "  ",
    })).error, "notes");
    assert.equal(adminValue(`SELECT status FROM "EquipmentFault" WHERE id = '${reported.faultId}'`), "PENDING");

    const completed = await completeEquipmentFault({
      sessionId: sam.sessionId, membershipId: sam.membershipId, faultId: reported.faultId, notes: "Replaced the hose",
    });
    assert.equal(completed.outcome, "completed");
    assert.equal(adminValue(`SELECT status || '|' || "resolutionNotes" || '|' || "completedByUserId" FROM "EquipmentFault" WHERE id = '${reported.faultId}'`), `DONE|Replaced the hose|${sam.userId}`);
    assert.notEqual(adminValue(`SELECT "completedAt" IS NULL FROM "EquipmentFault" WHERE id = '${reported.faultId}'`), "t");
    assert.equal(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${reported.faultId}' AND action = 'EQUIPMENT_FAULT_COMPLETED' AND "actorUserId" = '${sam.userId}'`), "1");
    assert.equal((await completeEquipmentFault({
      sessionId: owner.sessionId, membershipId: owner.membershipId, faultId: reported.faultId, notes: "Changed later",
    })).error, "closed");
    assert.equal(adminValue(`SELECT "completedByUserId" FROM "EquipmentFault" WHERE id = '${reported.faultId}'`), sam.userId);
    const listed = await listEquipmentFaults({ sessionId: owner.sessionId, membershipId: owner.membershipId });
    assert.equal(listed.faults[0].status, "DONE");
    assert.equal(listed.faults[0].resolutionNotes, "Replaced the hose");
    const awayList = await listEquipmentFaults({ sessionId: away.sessionId, membershipId: away.membershipId });
    assert.deepEqual(awayList.faults, []);
  });
});

async function openBusiness(label) {
  const email = `eqp118-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({
    plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`, timezone: "Australia/Adelaide",
  })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `eqp118-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
function addSite(businessId, createdByUserId, supervisorId, siteCode) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId, siteCode, siteName: siteCode, addressLine1: "10 North Street", suburb: "Adelaide", state: "SA",
      postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", supervisorId, createdByUserId,
    },
    select: { id: true },
  }));
}
function addAssignment(businessId, siteId, cleanerUserId, createdByUserId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const shift = await tx.shiftSchedule.create({
      data: { siteId, shiftName: "Morning", expectedDurationMinutes: 480, effectiveFrom: started, status: "ACTIVE", createdByUserId },
      select: { id: true },
    });
    await tx.siteAssignment.create({
      data: { shiftScheduleId: shift.id, cleanerUserId, startDate: started, assignmentStatus: "ACTIVE", createdByUserId },
    });
  });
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
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'eqp118-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "EquipmentFault" WHERE "equipmentId" IN (SELECT id FROM "Equipment" WHERE "businessId" = ANY(businesses));
    DELETE FROM "EquipmentQRLabel" WHERE "equipmentId" IN (SELECT id FROM "Equipment" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Equipment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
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
