import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fileValues = readEnvFile(resolve(root, ".env"));
const rolePassword = { app_api: fileValues.POSTGRES_API_PASSWORD || "", app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "" };
useRole("app_api");
for (const key of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { assignCleanerToShift } = await import("../../backend/dist/assign-cleaner-to-shift.js");
const { checkInAttendance } = await import("../../backend/dist/check-in-attendance.js");
const { createShiftSchedule } = await import("../../backend/dist/create-shift-schedule.js");
const { hashPassword } = await import("../../backend/dist/password.js");
const { registerOwner } = await import("../../backend/dist/register-owner.js");
const { registerSiteQr } = await import("../../backend/dist/register-site-qr.js");
const { signIn } = await import("../../backend/dist/sign-in.js");
const { remindCheckout } = await import("../dist/remind-checkout.js");
const { deliverCheckoutReminders } = await import("../dist/deliver-checkout-reminder.js");
const password = "correct-horse";
const jobNow = new Date();
const dueCheckIn = new Date(jobNow.getTime() - 9 * 60 * 60 * 1000);
const siteToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Adelaide", year: "numeric", month: "2-digit", day: "2-digit" }).format(dueCheckIn);
const siteWeekday = new Intl.DateTimeFormat("en-US", { timeZone: "Australia/Adelaide", weekday: "long" }).format(dueCheckIn).toUpperCase();

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt150-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("checkout reminder notification", { concurrency: 1, timeout: 120000 }, () => {
  it("delivers the required alert for open attendance on a Basic plan", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const casey = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const north = await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.site.create({
      data: { businessId: owner.businessId, siteCode: "ND-150", siteName: "North Depot", addressLine1: "10 North Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", supervisorId: sam.userId, createdByUserId: owner.userId },
      select: { id: true },
    }));
    const shift = await createShiftSchedule({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id,
      shiftName: "Morning", days: [siteWeekday], plannedStartTime: "09:00", expectedDurationMinutes: 480, effectiveFrom: siteToday,
    });
    assert.equal(shift.outcome, "created");
    assert.equal((await assignCleanerToShift({
      sessionId: owner.sessionId, membershipId: owner.membershipId, scheduleId: shift.shift.id,
      cleanerUserId: casey.userId, startDate: siteToday,
    })).outcome, "assigned");
    const code = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id });
    const due = await checkInAttendance({ sessionId: casey.sessionId, membershipId: casey.membershipId, token: code.token, now: dueCheckIn });
    assert.equal(due.outcome, "checked-in");
    await closePrismaClients();
    useRole("app_worker");
    assert.equal((await remindCheckout({ businessId: owner.businessId, now: jobNow })).reminded, 1);
    assert.equal((await deliverCheckoutReminders({ businessId: owner.businessId })).delivered, 1);
    assert.equal(adminValue(`SELECT "attendanceStatus" FROM "Attendance" WHERE id = '${due.attendance.id}'`), "CHECKED_IN");
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" n JOIN "NotificationType" t ON t.id = n."notificationTypeId" WHERE n."recipientUserId" = '${casey.userId}' AND t.code = 'ATTENDANCE_CHECKOUT_REMINDER' AND t.classification = 'REQUIRED'`), "1");
    assert.equal(adminValue(`SELECT message FROM "Notification" WHERE "recipientUserId" = '${casey.userId}'`), "The expected finish time has passed.");
    assert.equal(adminValue(`SELECT count(*) FROM "NotificationDelivery" d JOIN "Notification" n ON n.id = d."notificationId" WHERE n."recipientUserId" = '${casey.userId}' AND d.channel = 'EMAIL'`), "0");
    assert.equal((await deliverCheckoutReminders({ businessId: owner.businessId })).delivered, 0);
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" WHERE "recipientUserId" = '${casey.userId}'`), "1");
  });
});

async function openBusiness(label) {
  const email = `qlt150-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt150-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
function useRole(role) {
  process.env.APP_ENV = "development";
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = rolePassword[role] || "";
  process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
  process.env.INVITATION_LIFETIME_SECONDS = "604800";
  delete process.env.DATABASE_URL;
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"], {
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt150-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "ProcessedEvent" WHERE "eventId" IN (SELECT id FROM "OutboxEvent" WHERE "businessId" = ANY(businesses));
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Attendance" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRReplacement" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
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
END $$;`, stdio: ["pipe", "pipe", "pipe"] });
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
