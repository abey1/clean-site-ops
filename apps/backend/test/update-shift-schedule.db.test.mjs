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
  "DATABASE_URL",
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS",
  "INVITATION_LIFETIME_SECONDS",
  "APP_ENV",
  "APP_PUBLIC_ORIGIN",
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
const { createShiftSchedule } = await import("../dist/create-shift-schedule.js");
const { updateShiftSchedule } = await import("../dist/update-shift-schedule.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const now = new Date("2026-12-13T02:00:00.000Z");

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'sch010-%@example.test'`),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("shift change", { concurrency: 1, timeout: 120000 }, () => {
  it("changes a shift that has not ended and leaves recorded attendance alone", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const sid = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const away = await openBusiness("away");
    const north = await addSite(owner.businessId, owner.userId, {
      siteCode: "ND-1",
      siteName: "North Depot",
      status: "ACTIVE",
      supervisorId: sam.userId,
    });
    const created = await createShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      shiftName: "Morning",
      dayOfWeek: "MONDAY",
      plannedStartTime: "09:00",
      expectedDurationMinutes: 480,
      effectiveFrom: "2026-01-05",
    });
    assert.equal(created.outcome, "created");
    await recordAttendance(owner.businessId, owner.userId, cleaner.userId, north.id, created.shift.id, 480);

    const saved = await updateShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      scheduleId: created.shift.id,
      shiftName: "Afternoon",
      days: ["WEDNESDAY", "MONDAY"],
      plannedStartTime: "10:00",
      expectedDurationMinutes: 90,
      effectiveFrom: "2026-12-14",
      effectiveTo: "2027-01-31",
      status: "CANCELLED",
      businessId: away.businessId,
      now,
    });
    assert.equal(saved.outcome, "updated");
    assert.deepEqual(saved.shift.days, ["MONDAY", "WEDNESDAY"]);
    assert.equal(saved.shift.status, "ACTIVE");
    assert.equal(
      scheduleText(created.shift.id),
      "Afternoon||10:00|90|2026-12-14|2027-01-31|ACTIVE|MONDAY,WEDNESDAY",
    );
    assert.equal(attendanceDuration(created.shift.id), 480);
    assert.equal(attendanceCount(north.id), 1);
    assert.equal(auditText(created.shift.id).includes("Morning"), true);
    assert.equal(auditText(created.shift.id).includes("Afternoon"), true);

    const ended = await createShiftSchedule({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      shiftName: "Ended",
      dayOfWeek: "TUESDAY",
      plannedStartTime: "08:00",
      expectedDurationMinutes: 60,
      effectiveFrom: "2026-01-06",
      effectiveTo: "2026-12-12",
    });
    assert.deepEqual(
      await updateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: ended.shift.id,
        shiftName: "Still ended",
        dayOfWeek: "TUESDAY",
        plannedStartTime: "08:00",
        expectedDurationMinutes: 60,
        effectiveFrom: "2026-01-06",
        effectiveTo: "2026-12-12",
        now,
      }),
      { error: "future" },
    );
    assert.equal(scheduleText(ended.shift.id).startsWith("Ended|TUESDAY|"), true);

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.shiftSchedule.update({ where: { id: created.shift.id }, data: { status: "CANCELLED" } }),
    );
    assert.deepEqual(
      await updateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: created.shift.id,
        shiftName: "Afternoon",
        days: ["MONDAY"],
        plannedStartTime: "10:00",
        expectedDurationMinutes: 90,
        effectiveFrom: "2026-12-14",
        now,
      }),
      { error: "cancelled" },
    );
    assert.equal(scheduleText(created.shift.id).includes("|CANCELLED|"), true);
    assert.equal(attendanceDuration(created.shift.id), 480);

    const paused = await createShiftSchedule({
      sessionId: sam.sessionId,
      membershipId: sam.membershipId,
      siteId: north.id,
      shiftName: "Paused",
      dayOfWeek: "FRIDAY",
      plannedStartTime: "17:00",
      expectedDurationMinutes: 45,
      effectiveFrom: "2026-12-18",
    });
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.shiftSchedule.update({ where: { id: paused.shift.id }, data: { status: "PAUSED" } }),
    );
    const resumed = await updateShiftSchedule({
      sessionId: sam.sessionId,
      membershipId: sam.membershipId,
      scheduleId: paused.shift.id,
      shiftName: "Friday",
      dayOfWeek: "FRIDAY",
      plannedStartTime: "17:30",
      expectedDurationMinutes: 45,
      effectiveFrom: "2026-12-18",
      now,
    });
    assert.equal(resumed.outcome, "updated");
    assert.equal(resumed.shift.status, "PAUSED");
    assert.deepEqual(
      await updateShiftSchedule({
        sessionId: sid.sessionId,
        membershipId: sid.membershipId,
        scheduleId: paused.shift.id,
        shiftName: "Friday",
        dayOfWeek: "FRIDAY",
        plannedStartTime: "17:30",
        expectedDurationMinutes: 45,
        effectiveFrom: "2026-12-18",
        now,
      }),
      { error: "schedule" },
    );
    assert.deepEqual(
      await updateShiftSchedule({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        scheduleId: paused.shift.id,
        shiftName: "Friday",
        dayOfWeek: "FRIDAY",
        plannedStartTime: "17:30",
        expectedDurationMinutes: 45,
        effectiveFrom: "2026-12-18",
        now,
      }),
      { error: "forbidden" },
    );

    const awaySite = await addSite(away.businessId, away.userId, {
      siteCode: "AW-1",
      siteName: "Away Depot",
      status: "ACTIVE",
      supervisorId: null,
    });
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
      await updateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: awayShift.shift.id,
        shiftName: "Away",
        dayOfWeek: "MONDAY",
        plannedStartTime: "09:00",
        expectedDurationMinutes: 30,
        effectiveFrom: "2026-12-14",
        now,
      }),
      { error: "schedule" },
    );

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await updateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: paused.shift.id,
        shiftName: "Friday",
        dayOfWeek: "FRIDAY",
        plannedStartTime: "17:30",
        expectedDurationMinutes: 45,
        effectiveFrom: "2026-12-18",
        now,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await updateShiftSchedule({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: paused.shift.id,
        shiftName: "Friday",
        dayOfWeek: "FRIDAY",
        plannedStartTime: "17:30",
        expectedDurationMinutes: 45,
        effectiveFrom: "2026-12-18",
        now,
      }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/shifts/update",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/sites/shifts/update",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        scheduleId: paused.shift.id,
        shiftName: "Night",
        days: ["FRIDAY"],
        plannedStartTime: "18:00",
        expectedDurationMinutes: 50,
        effectiveFrom: "2026-12-18",
        businessId: away.businessId,
        status: "CANCELLED",
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.json().shift.shiftName, "Night");
    assert.equal(posted.json().shift.status, "PAUSED");
    assert.equal(posted.body.includes(away.businessId), false);
    assert.equal(scheduleText(paused.shift.id).startsWith("Night|FRIDAY|18:00|50|"), true);
    assert.equal(attendanceDuration(created.shift.id), 480);
    await app.close();
  });
});

function recordAttendance(businessId, ownerUserId, cleanerUserId, siteId, scheduleId, minutes) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const assignment = await tx.siteAssignment.create({
      data: {
        shiftScheduleId: scheduleId,
        cleanerUserId,
        startDate: new Date("2026-01-05T00:00:00.000Z"),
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
        checkedInAt: new Date("2026-12-01T23:00:00.000Z"),
        expectedDurationMinutes: minutes,
        expectedFinishAt: new Date("2026-12-02T07:00:00.000Z"),
      },
    });
  });
}

function addSite(businessId, createdByUserId, site) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.create({
      data: {
        businessId,
        siteCode: site.siteCode,
        siteName: site.siteName,
        addressLine1: "10 North Street",
        suburb: "Adelaide",
        state: "SA",
        postcode: "5000",
        country: "Australia",
        timezone: "Australia/Adelaide",
        status: site.status,
        supervisorId: site.supervisorId,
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
  const opened = await signIn({ email, password });
  assert.equal(opened.outcome, "signed-in");
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const owner = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return {
    email,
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
      await tx.supervisorProfile.create({
        data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" },
      });
    }
    if (role === "RECEPTIONIST") {
      await tx.receptionistProfile.create({
        data: { businessId, userId: user.id },
      });
    }
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({
        data: { businessId, userId: user.id, employmentStatus: "ACTIVE" },
      });
    }
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, sessionId: opened.sessionId, membershipId, email };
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
  return `sch010-${label}-${randomUUID()}@example.test`;
}

function scheduleText(scheduleId) {
  return adminValue(
    `SELECT "shiftName" || '|' || coalesce("dayOfWeek"::text, '') || '|' || to_char("plannedStartTime", 'HH24:MI') || '|' || "expectedDurationMinutes"::text || '|' || "effectiveFrom"::text || '|' || coalesce("effectiveTo"::text, '') || '|' || status::text || '|' || coalesce("recurrenceRule", '') FROM "ShiftSchedule" WHERE id = '${scheduleId}'`,
  );
}

function attendanceDuration(scheduleId) {
  return Number(
    adminValue(
      `SELECT "expectedDurationMinutes" FROM "Attendance" WHERE "shiftScheduleId" = '${scheduleId}'`,
    ),
  );
}

function attendanceCount(siteId) {
  return Number(adminValue(`SELECT count(*) FROM "Attendance" WHERE "siteId" = '${siteId}'`));
}

function auditText(scheduleId) {
  return adminValue(
    `SELECT coalesce("beforeData"::text, '') || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${scheduleId}' AND action = 'SHIFT_SCHEDULE_UPDATED'`,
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
    [
      "exec",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `DO $$
DECLARE
  ids uuid[];
  businesses uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sch010-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Attendance" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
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
END $$;`,
    ],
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
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
