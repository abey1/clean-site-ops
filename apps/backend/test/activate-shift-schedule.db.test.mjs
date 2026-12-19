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
const { activateShiftSchedule } = await import("../dist/activate-shift-schedule.js");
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
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'sch013-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("shift activation", { concurrency: 1, timeout: 120000 }, () => {
  it("restores a cancelled shift to ACTIVE and leaves history unchanged", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const sid = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const activeCleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const pausedCleaner = await addStaff(owner.businessId, "CLEANER", "Pat Cleaner");
    const endedCleaner = await addStaff(owner.businessId, "CLEANER", "Eli Cleaner");
    const away = await openBusiness("away");
    const north = await addSite(owner.businessId, owner.userId, "ND-1", sam.userId, "ACTIVE");
    const other = await addSite(owner.businessId, owner.userId, "OT-1", sam.userId, "ACTIVE");
    const created = await createShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      shiftName: "Morning",
      days: ["MONDAY", "WEDNESDAY", "FRIDAY"],
      plannedStartTime: "09:00",
      expectedDurationMinutes: 480,
      effectiveFrom: "2026-12-17",
      effectiveTo: "2027-03-17",
    });
    assert.equal(created.outcome, "created");
    await recordHistory(owner.businessId, owner.userId, north.id, created.shift.id, {
      activeCleanerId: activeCleaner.userId,
      pausedCleanerId: pausedCleaner.userId,
      endedCleanerId: endedCleaner.userId,
    });
    assert.deepEqual(
      await cancelShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: created.shift.id,
      }),
      { outcome: "cancelled" },
    );
    assert.equal(scheduleStatus(created.shift.id), "CANCELLED");

    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: sid.sessionId,
        membershipId: sid.membershipId,
        siteId: north.id,
        scheduleId: created.shift.id,
      }),
      { error: "schedule" },
    );
    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        siteId: north.id,
        scheduleId: created.shift.id,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: other.id,
        scheduleId: created.shift.id,
      }),
      { error: "schedule" },
    );
    const awaySite = await addSite(away.businessId, away.userId, "AW-1", null, "ACTIVE");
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
    await cancelShiftSchedule({
      sessionId: away.sessionId,
      membershipId: away.membershipId,
      scheduleId: awayShift.shift.id,
    });
    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: awaySite.id,
        scheduleId: awayShift.shift.id,
      }),
      { error: "schedule" },
    );
    assert.equal(scheduleStatus(awayShift.shift.id), "CANCELLED");

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.site.update({ where: { id: north.id }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        scheduleId: created.shift.id,
      }),
      { error: "inactive" },
    );
    assert.equal(scheduleStatus(created.shift.id), "CANCELLED");
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.site.update({ where: { id: north.id }, data: { status: "ACTIVE" } }),
    );

    const activated = await activateShiftSchedule({
      sessionId: sam.sessionId,
      membershipId: sam.membershipId,
      siteId: north.id,
      scheduleId: created.shift.id,
      businessId: away.businessId,
    });
    assert.deepEqual(activated, {
      outcome: "activated",
      shift: { id: created.shift.id, siteId: north.id, status: "ACTIVE" },
    });
    assert.equal(scheduleText(created.shift.id), "Morning|480|2026-12-17|2027-03-17|ACTIVE");
    assert.equal(assignmentText(created.shift.id), "ACTIVE,ENDED,PAUSED");
    assert.equal(attendanceCount(created.shift.id), 1);
    assert.equal(attendanceDuration(created.shift.id), 480);
    assert.equal(auditCount(created.shift.id), 1);
    assert.equal(auditText(created.shift.id).includes("CANCELLED"), true);
    assert.equal(auditText(created.shift.id).includes("ACTIVE"), true);
    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        scheduleId: created.shift.id,
      }),
      { error: "active" },
    );
    assert.equal(auditCount(created.shift.id), 1);

    const ended = await createShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      shiftName: "Ended",
      dayOfWeek: "TUESDAY",
      plannedStartTime: "08:00",
      expectedDurationMinutes: 60,
      effectiveFrom: "2026-11-01",
      effectiveTo: "2026-11-30",
    });
    await cancelShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      scheduleId: ended.shift.id,
    });
    assert.deepEqual(
      await activateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        scheduleId: ended.shift.id,
        now: new Date("2026-12-19T00:00:00.000Z"),
      }),
      { error: "ended" },
    );
    assert.equal(scheduleStatus(ended.shift.id), "CANCELLED");
    assert.equal(auditCount(ended.shift.id), 0);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/shifts/activate",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    await cancelShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      scheduleId: created.shift.id,
    });
    const posted = await app.inject({
      method: "POST",
      url: "/sites/shifts/activate",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        scheduleId: created.shift.id,
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), {
      outcome: "activated",
      shift: { id: created.shift.id, siteId: north.id, status: "ACTIVE" },
    });
    assert.equal(posted.body.includes(away.businessId), false);
    assert.equal(scheduleStatus(created.shift.id), "ACTIVE");
    await app.close();
  });
});

function recordHistory(businessId, ownerUserId, siteId, scheduleId, cleaners) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const active = await tx.siteAssignment.create({
      data: {
        shiftScheduleId: scheduleId,
        cleanerUserId: cleaners.activeCleanerId,
        startDate: new Date("2026-12-17T00:00:00.000Z"),
        assignmentStatus: "ACTIVE",
        createdByUserId: ownerUserId,
      },
      select: { id: true },
    });
    await tx.siteAssignment.create({
      data: {
        shiftScheduleId: scheduleId,
        cleanerUserId: cleaners.pausedCleanerId,
        startDate: new Date("2026-12-17T00:00:00.000Z"),
        assignmentStatus: "PAUSED",
        createdByUserId: ownerUserId,
      },
    });
    await tx.siteAssignment.create({
      data: {
        shiftScheduleId: scheduleId,
        cleanerUserId: cleaners.endedCleanerId,
        startDate: new Date("2026-12-17T00:00:00.000Z"),
        endDate: new Date("2026-12-18T00:00:00.000Z"),
        assignmentStatus: "ENDED",
        createdByUserId: ownerUserId,
      },
    });
    await tx.attendance.create({
      data: {
        cleanerUserId: cleaners.activeCleanerId,
        siteId,
        siteAssignmentId: active.id,
        shiftScheduleId: scheduleId,
        checkedInAt: new Date("2026-12-17T23:00:00.000Z"),
        expectedDurationMinutes: 480,
        expectedFinishAt: new Date("2026-12-18T07:00:00.000Z"),
      },
    });
  });
}

function addSite(businessId, createdByUserId, siteCode, supervisorId, status) {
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
        status,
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
  return `sch013-${label}-${randomUUID()}@example.test`;
}

function scheduleStatus(scheduleId) {
  return adminValue(`SELECT status::text FROM "ShiftSchedule" WHERE id = '${scheduleId}'`);
}

function scheduleText(scheduleId) {
  return adminValue(
    `SELECT "shiftName" || '|' || "expectedDurationMinutes"::text || '|' || to_char("effectiveFrom", 'YYYY-MM-DD') || '|' || to_char("effectiveTo", 'YYYY-MM-DD') || '|' || status::text FROM "ShiftSchedule" WHERE id = '${scheduleId}'`,
  );
}

function assignmentText(scheduleId) {
  return adminValue(
    `SELECT string_agg("assignmentStatus"::text, ',' ORDER BY "assignmentStatus"::text) FROM "SiteAssignment" WHERE "shiftScheduleId" = '${scheduleId}'`,
  );
}

function attendanceCount(scheduleId) {
  return Number(adminValue(`SELECT count(*) FROM "Attendance" WHERE "shiftScheduleId" = '${scheduleId}'`));
}

function attendanceDuration(scheduleId) {
  return Number(adminValue(`SELECT "expectedDurationMinutes" FROM "Attendance" WHERE "shiftScheduleId" = '${scheduleId}'`));
}

function auditCount(scheduleId) {
  return Number(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${scheduleId}' AND action = 'SHIFT_SCHEDULE_ACTIVATED'`));
}

function auditText(scheduleId) {
  return adminValue(
    `SELECT coalesce("beforeData"::text, '') || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${scheduleId}' AND action = 'SHIFT_SCHEDULE_ACTIVATED'`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sch013-%@example.test';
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
