import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);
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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { assignCleanerToShift } = await import("../dist/assign-cleaner-to-shift.js");
const { checkInAttendance } = await import("../dist/check-in-attendance.js");
const { createShiftSchedule } = await import("../dist/create-shift-schedule.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const checkedInAt = new Date();
const siteToday = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Adelaide",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(checkedInAt);
const siteWeekday = new Intl.DateTimeFormat("en-US", {
  timeZone: "Australia/Adelaide",
  weekday: "long",
}).format(checkedInAt).toUpperCase();

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'att005-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("check-in eligibility", { concurrency: 1, timeout: 120000 }, () => {
  it("writes no attendance when the label, assignment, or open check fails", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const casey = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const north = await addSite(owner.businessId, owner.userId, "North Depot", "ND-1", sam.userId);
    const created = await createShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      shiftName: "Morning",
      days: [siteWeekday],
      plannedStartTime: "09:00",
      expectedDurationMinutes: 480,
      effectiveFrom: siteToday,
    });
    assert.equal(created.outcome, "created");
    const assigned = await assignCleanerToShift({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      scheduleId: created.shift.id,
      cleanerUserId: casey.userId,
      startDate: siteToday,
    });
    assert.equal(assigned.outcome, "assigned");
    const active = await registerSiteQr({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
    });
    assert.equal(active.outcome, "registered");

    await expectNoAttendance(owner.businessId, casey, "", "label");
    await expectNoAttendance(owner.businessId, casey, "not-a-site-code", "label");

    await setAssignmentStatus(owner.businessId, casey.userId, "PAUSED");
    await expectNoAttendance(owner.businessId, casey, active.token, "assignment");
    await setAssignmentStatus(owner.businessId, casey.userId, "ENDED");
    await expectNoAttendance(owner.businessId, casey, active.token, "assignment");
    await setAssignmentStatus(owner.businessId, casey.userId, "ACTIVE");

    await setScheduleStatus(owner.businessId, created.shift.id, "CANCELLED");
    await expectNoAttendance(owner.businessId, casey, active.token, "assignment");
    await setScheduleStatus(owner.businessId, created.shift.id, "PAUSED");
    await expectNoAttendance(owner.businessId, casey, active.token, "assignment");
    await setScheduleStatus(owner.businessId, created.shift.id, "ACTIVE");

    await setAssignmentStart(owner.businessId, casey.userId, "2027-02-01");
    await expectNoAttendance(owner.businessId, casey, active.token, "assignment");
    await setAssignmentStart(owner.businessId, casey.userId, siteToday);

    await setSiteStatus(owner.businessId, north.id, "INACTIVE");
    await expectNoAttendance(owner.businessId, casey, active.token, "label");
    await setSiteStatus(owner.businessId, north.id, "ACTIVE");

    for (const status of ["RETIRED", "PENDING", "DAMAGED"]) {
      await setLabelStatus(owner.businessId, north.id, status);
      await expectNoAttendance(owner.businessId, casey, active.token, "label");
    }
    await setLabelStatus(owner.businessId, north.id, "ACTIVE");

    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    await expectNoAttendance(owner.businessId, casey, active.token, "subscription");
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });

    const [first, second] = await Promise.all([
      checkInAttendance({
        sessionId: casey.sessionId,
        membershipId: casey.membershipId,
        token: active.token,
        now: checkedInAt,
      }),
      checkInAttendance({
        sessionId: casey.sessionId,
        membershipId: casey.membershipId,
        token: active.token,
        now: checkedInAt,
      }),
    ]);
    const outcomes = [first, second].map((result) => result.outcome ?? result.error);
    assert.deepEqual(outcomes.filter((outcome) => outcome === "checked-in").length, 1);
    assert.deepEqual(outcomes.filter((outcome) => outcome === "open").length, 1);
    assert.equal(await attendanceCount(owner.businessId, casey.userId), 1);
    assert.equal(JSON.stringify([first, second]).includes(active.token), false);
  });
});

async function expectNoAttendance(businessId, cleaner, token, error) {
  const before = await attendanceCount(businessId, cleaner.userId);
  const result = await checkInAttendance({
    sessionId: cleaner.sessionId,
    membershipId: cleaner.membershipId,
    token,
    now: checkedInAt,
  });
  assert.equal(result.error, error);
  assert.equal(result.attendance, undefined);
  assert.equal(await attendanceCount(businessId, cleaner.userId), before);
}

function attendanceCount(businessId, userId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.attendance.count({ where: { cleanerUserId: userId } }),
  );
}

function setAssignmentStatus(businessId, userId, assignmentStatus) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.siteAssignment.updateMany({ where: { cleanerUserId: userId }, data: { assignmentStatus } }),
  );
}

function setAssignmentStart(businessId, userId, startDate) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.siteAssignment.updateMany({ where: { cleanerUserId: userId }, data: { startDate: new Date(`${startDate}T00:00:00.000Z`) } }),
  );
}

function setScheduleStatus(businessId, scheduleId, status) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.shiftSchedule.update({ where: { id: scheduleId }, data: { status } }),
  );
}

function setSiteStatus(businessId, siteId, status) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.update({ where: { id: siteId }, data: { status } }),
  );
}

function setLabelStatus(businessId, siteId, labelStatus) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.qRLabel.updateMany({ where: { siteId }, data: { labelStatus } }),
  );
}

function addSite(businessId, createdByUserId, siteName, siteCode, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.create({
      data: {
        businessId,
        siteCode,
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
    }),
  );
}

async function openBusiness(label) {
  const email = uniqueEmail(label);
  const created = await registerOwner(sample(email));
  assert.equal(created.outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const owner = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return {
    userId: owner.id,
    sessionId: signedIn.sessionId,
    membershipId: signedIn.membershipId,
    businessId: stored.businessId,
    subscriptionId: stored.id,
  };
}

async function addStaff(businessId, role, name) {
  const email = uniqueEmail(`${role.toLowerCase()}-${name.split(" ")[0].toLowerCase()}`);
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: hashPassword(password),
      accountStatus: "ACTIVE",
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId: user.id, businessId, role },
      select: { id: true },
    });
    if (role === "SUPERVISOR") {
      await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
    }
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    }
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}

function storeSubscription(businessId, subscriptionId, data) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.subscription.update({ where: { id: subscriptionId }, data }),
  );
}

function sample(email) {
  return {
    plan: "BASIC",
    name: "Ada Owner",
    email,
    password,
    legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  };
}

function uniqueEmail(label) {
  return `att005-${label}-${randomUUID()}@example.test`;
}

function subscriptionFor(email) {
  const output = adminValue(
    `SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`,
  );
  const [id, businessId] = output.split("|");
  return { id, businessId };
}

function adminValue(sql) {
  return execFileSync(
    "docker",
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql],
    { encoding: "utf8" },
  ).trim();
}

function adminCleanup() {
  execFileSync(
    "docker",
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1", "-c",
      `DO $$
DECLARE ids uuid[]; businesses uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'att005-%@example.test';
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
END $$;`],
    { stdio: "pipe" },
  );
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
