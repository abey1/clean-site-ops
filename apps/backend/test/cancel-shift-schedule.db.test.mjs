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
const { buildApp } = await import("../dist/app.js");
const { cancelShiftSchedule } = await import("../dist/cancel-shift-schedule.js");
const { createShiftSchedule } = await import("../dist/create-shift-schedule.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'sch012-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("shift cancellation", { concurrency: 1, timeout: 120000 }, () => {
  it("cancels a shift and keeps the attendance already recorded", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const sid = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const away = await openBusiness("away");
    const north = await addSite(owner.businessId, owner.userId, "ND-1", sam.userId);
    const created = await createShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      shiftName: "Morning",
      dayOfWeek: "MONDAY",
      plannedStartTime: "09:00",
      expectedDurationMinutes: 480,
      effectiveFrom: "2026-12-14",
    });
    assert.equal(created.outcome, "created");
    await recordAttendance(owner.businessId, owner.userId, cleaner.userId, north.id, created.shift.id);

    const cancelled = await cancelShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      scheduleId: created.shift.id,
      businessId: away.businessId,
    });
    assert.deepEqual(cancelled, { outcome: "cancelled" });
    assert.equal(scheduleText(created.shift.id), "Morning|MONDAY|480|CANCELLED");
    assert.equal(attendanceDuration(created.shift.id), 480);
    assert.equal(attendanceCount(north.id), 1);
    assert.equal(auditCount(created.shift.id), 1);
    assert.equal(auditText(created.shift.id).includes("ACTIVE"), true);
    assert.equal(auditText(created.shift.id).includes("CANCELLED"), true);
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: created.shift.id,
      }),
      { error: "cancelled" },
    );
    assert.equal(auditCount(created.shift.id), 1);

    const paused = await createShiftSchedule({
      sessionId: sam.sessionId,
      membershipId: sam.membershipId,
      siteId: north.id,
      shiftName: "Friday",
      dayOfWeek: "FRIDAY",
      plannedStartTime: "17:00",
      expectedDurationMinutes: 45,
      effectiveFrom: "2026-12-18",
    });
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.shiftSchedule.update({ where: { id: paused.shift.id }, data: { status: "PAUSED" } }),
    );
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: sid.sessionId,
        membershipId: sid.membershipId,
        scheduleId: paused.shift.id,
      }),
      { error: "schedule" },
    );
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: sam.sessionId,
        membershipId: sam.membershipId,
        scheduleId: paused.shift.id,
      }),
      { outcome: "cancelled" },
    );
    assert.equal(scheduleText(paused.shift.id).endsWith("|CANCELLED"), true);
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: sam.sessionId,
        membershipId: sam.membershipId,
        scheduleId: paused.shift.id,
      }),
      { error: "cancelled" },
    );
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        scheduleId: randomUUID(),
      }),
      { error: "forbidden" },
    );

    const awaySite = await addSite(away.businessId, away.userId, "AW-1", null);
    const awayShift = await createShiftSchedule({
      sessionId: away.sessionId,
      membershipId: away.membershipId,
      siteId: awaySite.id,
      shiftName: "Away",
      dayOfWeek: "MONDAY",
      plannedStartTime: "09:00",
      expectedDurationMinutes: 30,
      effectiveFrom: "2026-12-14",
    });
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: awayShift.shift.id,
      }),
      { error: "schedule" },
    );
    assert.equal(scheduleText(awayShift.shift.id).endsWith("|ACTIVE"), true);

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: awayShift.shift.id,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: awayShift.shift.id,
      }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/shifts/cancel",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/sites/shifts/cancel",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: away.sessionId,
        membershipId: away.membershipId,
        scheduleId: awayShift.shift.id,
        businessId: owner.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "cancelled" });
    assert.equal(posted.body.includes(owner.businessId), false);
    assert.equal(scheduleText(awayShift.shift.id).endsWith("|CANCELLED"), true);
    assert.equal(attendanceDuration(created.shift.id), 480);
    await app.close();
  });
});

function recordAttendance(businessId, ownerUserId, cleanerUserId, siteId, scheduleId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const assignment = await tx.siteAssignment.create({
      data: {
        shiftScheduleId: scheduleId,
        cleanerUserId,
        startDate: new Date("2026-12-14T00:00:00.000Z"),
        assignmentStatus: "ACTIVE",
        createdByUserId: ownerUserId,
      },
      select: { id: true },
    });
    await tx.attendance.create({
      data: {
        cleanerUserId,
        siteId,
        siteAssignmentId: assignment.id,
        shiftScheduleId: scheduleId,
        checkedInAt: new Date("2026-12-14T23:00:00.000Z"),
        expectedDurationMinutes: 480,
        expectedFinishAt: new Date("2026-12-15T07:00:00.000Z"),
      },
    });
  });
}

function addSite(businessId, createdByUserId, siteCode, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.create({
      data: {
        businessId,
        siteCode,
        siteName: siteCode,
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
    if (role === "RECEPTIONIST") {
      await tx.receptionistProfile.create({ data: { businessId, userId: user.id } });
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
  return `sch012-${label}-${randomUUID()}@example.test`;
}

function scheduleText(scheduleId) {
  return adminValue(
    `SELECT "shiftName" || '|' || coalesce("dayOfWeek"::text, '') || '|' || "expectedDurationMinutes"::text || '|' || status::text FROM "ShiftSchedule" WHERE id = '${scheduleId}'`,
  );
}

function attendanceDuration(scheduleId) {
  return Number(adminValue(`SELECT "expectedDurationMinutes" FROM "Attendance" WHERE "shiftScheduleId" = '${scheduleId}'`));
}

function attendanceCount(siteId) {
  return Number(adminValue(`SELECT count(*) FROM "Attendance" WHERE "siteId" = '${siteId}'`));
}

function auditCount(scheduleId) {
  return Number(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${scheduleId}' AND action = 'SHIFT_SCHEDULE_CANCELLED'`));
}

function auditText(scheduleId) {
  return adminValue(
    `SELECT coalesce("beforeData"::text, '') || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${scheduleId}' AND action = 'SHIFT_SCHEDULE_CANCELLED'`,
  );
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sch012-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Attendance" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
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
