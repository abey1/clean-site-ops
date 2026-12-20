import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
const savedKeys = [
  "DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "APP_ENV", "APP_PUBLIC_ORIGIN",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
process.env.INVITATION_LIFETIME_SECONDS = "604800";
process.env.APP_ENV = "development";
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { assignCleanerToShift } = await import("../dist/assign-cleaner-to-shift.js");
const { checkInAttendance } = await import("../dist/check-in-attendance.js");
const { createShiftSchedule } = await import("../dist/create-shift-schedule.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { reviewAttendance } = await import("../dist/review-attendance.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const checkedInAt = new Date();
const remindedAt = new Date(checkedInAt.getTime() + 60_000);
const siteToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Adelaide", year: "numeric", month: "2-digit", day: "2-digit" }).format(checkedInAt);
const siteWeekday = new Intl.DateTimeFormat("en-US", { timeZone: "Australia/Adelaide", weekday: "long" }).format(checkedInAt).toUpperCase();

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'att010-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("attendance review", { concurrency: 1, timeout: 120000 }, () => {
  it("shows an owner the business and a supervisor only their sites, with no approval", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const pat = await addStaff(owner.businessId, "SUPERVISOR", "Pat Supervisor");
    const rita = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const casey = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const drew = await addStaff(owner.businessId, "CLEANER", "Drew Cleaner");
    const north = await addSite(owner.businessId, owner.userId, "North Depot", "ND-1", sam.userId);
    const south = await addSite(owner.businessId, owner.userId, "South Depot", "SD-1", pat.userId);
    const northShift = await createShiftSchedule({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id,
      shiftName: "Morning", days: [siteWeekday], plannedStartTime: "09:00", expectedDurationMinutes: 480, effectiveFrom: siteToday,
    });
    const southShift = await createShiftSchedule({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: south.id,
      shiftName: "Evening", days: [siteWeekday], plannedStartTime: "17:00", expectedDurationMinutes: 240, effectiveFrom: siteToday,
    });
    assert.equal(northShift.outcome, "created");
    assert.equal(southShift.outcome, "created");
    assert.equal((await assignCleanerToShift({
      sessionId: owner.sessionId, membershipId: owner.membershipId, scheduleId: northShift.shift.id,
      cleanerUserId: casey.userId, startDate: siteToday,
    })).outcome, "assigned");
    assert.equal((await assignCleanerToShift({
      sessionId: owner.sessionId, membershipId: owner.membershipId, scheduleId: southShift.shift.id,
      cleanerUserId: drew.userId, startDate: siteToday,
    })).outcome, "assigned");
    const northCode = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id });
    const southCode = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: south.id });
    const caseyIn = await checkInAttendance({ sessionId: casey.sessionId, membershipId: casey.membershipId, token: northCode.token, now: checkedInAt });
    const drewIn = await checkInAttendance({ sessionId: drew.sessionId, membershipId: drew.membershipId, token: southCode.token, now: checkedInAt });
    assert.equal(caseyIn.outcome, "checked-in");
    assert.equal(drewIn.outcome, "checked-in");
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.attendance.update({ where: { id: caseyIn.attendance.id }, data: { reminderSentAt: remindedAt } }),
    );

    const ownerView = await reviewAttendance({ sessionId: owner.sessionId, membershipId: owner.membershipId, now: remindedAt });
    assert.equal(ownerView.outcome, "listed");
    assert.deepEqual(ownerView.attendance.map((row) => row.cleanerName).sort(), ["Casey Cleaner", "Drew Cleaner"]);
    const caseyRow = ownerView.attendance.find((row) => row.cleanerName === "Casey Cleaner");
    assert.equal(caseyRow.siteName, "North Depot");
    assert.equal(caseyRow.cleanerUserId, casey.userId);
    assert.equal(typeof caseyRow.cleanerEmail, "string");
    assert.equal(caseyRow.expectedDurationMinutes, 480);
    assert.equal(caseyRow.recordedDurationMinutes, null);
    assert.equal(caseyRow.checkedInAt, checkedInAt.toISOString());
    assert.equal(caseyRow.checkedOutAt, null);
    assert.equal(caseyRow.reminderSentAt, remindedAt.toISOString());
    assert.equal(caseyRow.attendanceStatus, "CHECKED_IN");
    assert.equal(JSON.stringify(ownerView).includes("approve"), false);

    const samView = await reviewAttendance({ sessionId: sam.sessionId, membershipId: sam.membershipId, now: remindedAt });
    assert.equal(samView.outcome, "listed");
    assert.deepEqual(samView.attendance.map((row) => row.siteName), ["North Depot"]);
    assert.equal(samView.attendance[0].cleanerName, "Casey Cleaner");
    const patView = await reviewAttendance({ sessionId: pat.sessionId, membershipId: pat.membershipId, now: remindedAt });
    assert.equal(patView.outcome, "listed");
    assert.deepEqual(patView.attendance.map((row) => `${row.siteName}|${row.cleanerName}|${row.reminderSentAt}`), ["South Depot|Drew Cleaner|null"]);
    assert.equal((await reviewAttendance({ sessionId: rita.sessionId, membershipId: rita.membershipId })).error, "forbidden");
    assert.equal((await reviewAttendance({ sessionId: casey.sessionId, membershipId: casey.membershipId })).error, "forbidden");
    assert.equal(JSON.stringify(samView).includes(drewIn.attendance.id), false);

    const app = await buildApp();
    const anonymous = await app.inject({ method: "POST", url: "/attendance/review", headers: { "content-type": "application/json" }, payload: {} });
    assert.equal(anonymous.statusCode, 401);
    await app.close();
  });
});

function addSite(businessId, createdByUserId, siteName, siteCode, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: { businessId, siteCode, siteName, addressLine1: "10 North Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", supervisorId, createdByUserId },
    select: { id: true },
  }));
}
async function openBusiness(label) {
  const email = uniqueEmail(label);
  assert.equal((await registerOwner(sample(email))).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const owner = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return { userId: owner.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId, subscriptionId: stored.id };
}
async function addStaff(businessId, role, name) {
  const email = uniqueEmail(`${role.toLowerCase()}-${name.split(" ")[0].toLowerCase()}`);
  const user = await prisma.user.create({ data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() }, select: { id: true } });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "SUPERVISOR") await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
    if (role === "RECEPTIONIST") await tx.receptionistProfile.create({ data: { businessId, userId: user.id } });
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}
function storeSubscription(businessId, subscriptionId, data) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.subscription.update({ where: { id: subscriptionId }, data }));
}
function sample(email) {
  return { plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" };
}
function uniqueEmail(label) { return `att010-${label}-${randomUUID()}@example.test`; }
function subscriptionFor(email) {
  const output = adminValue(`SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`);
  const [id, businessId] = output.split("|");
  return { id, businessId };
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1", "-c",
    `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'att010-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Attendance" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRReplacement" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Invitation" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "ReceptionistProfile" WHERE "businessId" = ANY(businesses);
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
END $$;`], { stdio: "pipe" });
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
