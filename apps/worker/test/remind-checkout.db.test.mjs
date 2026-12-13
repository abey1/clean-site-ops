import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fileValues = readEnvFile(resolve(root, ".env"));
const savedKeys = [
  "DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "APP_ENV", "APP_PUBLIC_ORIGIN",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));
const rolePassword = {
  app_api: fileValues.POSTGRES_API_PASSWORD || "",
  app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
};
useRole("app_api");

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { assignCleanerToShift } = await import("../../backend/dist/assign-cleaner-to-shift.js");
const { checkInAttendance } = await import("../../backend/dist/check-in-attendance.js");
const { checkOutAttendance } = await import("../../backend/dist/check-out-attendance.js");
const { createShiftSchedule } = await import("../../backend/dist/create-shift-schedule.js");
const { hashPassword } = await import("../../backend/dist/password.js");
const { registerOwner } = await import("../../backend/dist/register-owner.js");
const { registerSiteQr } = await import("../../backend/dist/register-site-qr.js");
const { signIn } = await import("../../backend/dist/sign-in.js");
const { remindCheckout } = await import("../dist/remind-checkout.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const jobNow = new Date();
const dueCheckIn = new Date(jobNow.getTime() - 9 * 60 * 60 * 1000);
const siteToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Adelaide", year: "numeric", month: "2-digit", day: "2-digit" }).format(dueCheckIn);
const siteWeekday = new Intl.DateTimeFormat("en-US", { timeZone: "Australia/Adelaide", weekday: "long" }).format(dueCheckIn).toUpperCase();

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'att006-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("checkout reminder", { concurrency: 1, timeout: 120000 }, () => {
  it("records one reminder at the snapshotted finish time and does not check the cleaner out", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const casey = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const drew = await addStaff(owner.businessId, "CLEANER", "Drew Cleaner");
    const riley = await addStaff(owner.businessId, "CLEANER", "Riley Cleaner");
    const awayCleaner = await addStaff(away.businessId, "CLEANER", "Away Cleaner");
    const awaySupervisor = await addStaff(away.businessId, "SUPERVISOR", "Away Supervisor");
    const north = await addSite(owner.businessId, owner.userId, "North Depot", "ND-1", sam.userId);
    const awaySite = await addSite(away.businessId, away.userId, "Away Depot", "AD-1", awaySupervisor.userId);
    const shift = await createShiftSchedule({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id,
      shiftName: "Morning", days: [siteWeekday], plannedStartTime: "09:00", expectedDurationMinutes: 480, effectiveFrom: siteToday,
    });
    const awayShift = await createShiftSchedule({
      sessionId: away.sessionId, membershipId: away.membershipId, siteId: awaySite.id,
      shiftName: "Morning", days: [siteWeekday], plannedStartTime: "09:00", expectedDurationMinutes: 480, effectiveFrom: siteToday,
    });
    assert.equal(shift.outcome, "created");
    assert.equal(awayShift.outcome, "created");
    for (const [business, schedule, cleaner] of [
      [owner, shift, casey], [owner, shift, drew], [owner, shift, riley], [away, awayShift, awayCleaner],
    ]) {
      assert.equal((await assignCleanerToShift({
        sessionId: business.sessionId, membershipId: business.membershipId, scheduleId: schedule.shift.id,
        cleanerUserId: cleaner.userId, startDate: siteToday,
      })).outcome, "assigned");
    }
    const northCode = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id });
    const awayCode = await registerSiteQr({ sessionId: away.sessionId, membershipId: away.membershipId, siteId: awaySite.id });
    const due = await checkInAttendance({ sessionId: casey.sessionId, membershipId: casey.membershipId, token: northCode.token, now: dueCheckIn });
    const finished = await checkInAttendance({ sessionId: drew.sessionId, membershipId: drew.membershipId, token: northCode.token, now: dueCheckIn });
    const future = await checkInAttendance({ sessionId: riley.sessionId, membershipId: riley.membershipId, token: northCode.token, now: jobNow });
    const other = await checkInAttendance({ sessionId: awayCleaner.sessionId, membershipId: awayCleaner.membershipId, token: awayCode.token, now: dueCheckIn });
    assert.equal(due.outcome, "checked-in");
    assert.equal(finished.outcome, "checked-in");
    assert.equal(future.outcome, "checked-in");
    assert.equal(other.outcome, "checked-in");
    const checkedOut = await checkOutAttendance({
      sessionId: drew.sessionId, membershipId: drew.membershipId, now: new Date(dueCheckIn.getTime() + 30 * 60_000),
    });
    assert.equal(checkedOut.outcome, "checked-out");

    await assert.rejects(() => remindCheckout({ businessId: owner.businessId, now: jobNow }), /DB_USER must be app_worker/);
    await closePrismaClients();
    useRole("app_worker");

    const first = await remindCheckout({ businessId: owner.businessId, now: jobNow });
    assert.equal(first.reminded, 1);
    const dueRow = attendanceRow(due.attendance.id);
    assert.equal(dueRow.status, "CHECKED_IN");
    assert.equal(dueRow.checkedOutAt, "");
    assert.equal(dueRow.reminderSentAt !== "", true);
    const finishedRow = attendanceRow(finished.attendance.id);
    assert.equal(finishedRow.status, "CHECKED_OUT");
    assert.equal(finishedRow.reminderSentAt, "");
    assert.equal(finishedRow.checkedOutAt !== "", true);
    const futureRow = attendanceRow(future.attendance.id);
    assert.equal(futureRow.status, "CHECKED_IN");
    assert.equal(futureRow.reminderSentAt, "");
    assert.equal(futureRow.checkedOutAt, "");
    assert.equal(attendanceRow(other.attendance.id).reminderSentAt, "");

    const key = `attendance-checkout-reminder:${due.attendance.id}`;
    assert.equal(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "deduplicationKey" = '${key}'`), "1");
    assert.equal(adminValue(`SELECT "eventType" || '|' || status FROM "OutboxEvent" WHERE "deduplicationKey" = '${key}'`), "ATTENDANCE_CHECKOUT_REMINDER|PENDING");
    const payload = adminValue(`SELECT payload::text FROM "OutboxEvent" WHERE "deduplicationKey" = '${key}'`);
    assert.equal(payload.includes("checkedOutAt"), false);
    assert.equal(payload.includes(due.attendance.expectedFinishAt), true);
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" WHERE "businessId" = '${owner.businessId}'`), "0");

    const second = await remindCheckout({ businessId: owner.businessId, now: new Date(jobNow.getTime() + 60_000) });
    assert.equal(second.reminded, 0);
    assert.equal(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "deduplicationKey" = '${key}'`), "1");
    assert.equal(attendanceRow(due.attendance.id).checkedOutAt, "");
    assert.equal(attendanceRow(due.attendance.id).status, "CHECKED_IN");
  });
});

function attendanceRow(id) {
  const output = adminValue(`SELECT "attendanceStatus" || '|' || COALESCE("checkedOutAt"::text, '') || '|' || COALESCE("reminderSentAt"::text, '') FROM "Attendance" WHERE id = '${id}'`);
  const [status, checkedOutAt, reminderSentAt] = output.split("|");
  return { status, checkedOutAt, reminderSentAt };
}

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
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const owner = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return { userId: owner.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = uniqueEmail(`${role.toLowerCase()}-${name.split(" ")[0].toLowerCase()}`);
  const user = await prisma.user.create({ data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() }, select: { id: true } });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "SUPERVISOR") await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}
function sample(email) {
  return { plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" };
}
function uniqueEmail(label) { return `att006-${label}-${randomUUID()}@example.test`; }
function subscriptionFor(email) {
  const output = adminValue(`SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`);
  const [id, businessId] = output.split("|");
  return { id, businessId };
}
function useRole(role) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = rolePassword[role] || "";
  process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
  process.env.INVITATION_LIFETIME_SECONDS = "604800";
  process.env.APP_ENV = "development";
  delete process.env.DATABASE_URL;
  delete process.env.APP_PUBLIC_ORIGIN;
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1", "-c",
    `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'att006-%@example.test';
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
