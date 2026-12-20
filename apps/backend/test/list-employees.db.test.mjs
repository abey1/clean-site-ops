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
const { listEmployees } = await import("../dist/list-employees.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const hiddenPhone = "0400999999";
const visiblePhone = "0400111222";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp006-%@example.test'`),
  );
  const sites = Number(
    adminValue(
      `SELECT count(*) FROM "Site" s JOIN "Business" b ON b.id = s."businessId" WHERE b."businessEmail" ILIKE 'office-emp006-%@example.test'`,
    ),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
  assert.equal(sites, 0);
});

describe("employee list", { concurrency: 1, timeout: 120000 }, () => {
  it("shows the owner every membership and the supervisor only assigned cleaners", async () => {
    const owner = await openBusiness("owner");
    const other = await openBusiness("other");
    const supervisor = await addPerson(owner.businessId, "SUPERVISOR", "Sam Supervisor", {
      employeeNumber: "SUP-44",
      supervisorStatus: "ACTIVE",
    });
    const receptionist = await addPerson(owner.businessId, "RECEPTIONIST", "Rita Reception", {
      employeeNumber: "HIDE-RECEPTION",
      receptionLocation: "Front desk",
    });
    const active = await addPerson(owner.businessId, "CLEANER", "Casey Cleaner", {
      employeeNumber: "SHOW-CLEANER",
      employmentStatus: "ACTIVE",
      emergencyContactPhone: visiblePhone,
      startDate: true,
    });
    const paused = await addPerson(owner.businessId, "CLEANER", "Pat Paused", {
      employeeNumber: "PAUSED-CLEANER",
      employmentStatus: "ACTIVE",
    });
    const ended = await addPerson(owner.businessId, "CLEANER", "Eve Ended", {
      employeeNumber: "ENDED-CLEANER",
      employmentStatus: "ACTIVE",
    });
    const deactivated = await addPerson(owner.businessId, "CLEANER", "Dee Dormant", {
      employeeNumber: "DEACTIVATED-CLEANER",
      employmentStatus: "ACTIVE",
      deactivated: true,
    });
    const elsewhere = await addPerson(owner.businessId, "CLEANER", "Uma Unassigned", {
      employeeNumber: "OTHER-SITE",
      employmentStatus: "ACTIVE",
      emergencyContactPhone: hiddenPhone,
    });
    const far = await addPerson(other.businessId, "CLEANER", "Far Cleaner", {
      employeeNumber: "FAR-CLEANER",
      employmentStatus: "ACTIVE",
    });
    const shiftId = await openShift(owner.businessId, owner.userId, supervisor.userId, "NORTH");
    await assign(owner.businessId, owner.userId, shiftId, active.userId, "ACTIVE");
    await assign(owner.businessId, owner.userId, shiftId, paused.userId, "PAUSED");
    await assign(owner.businessId, owner.userId, shiftId, ended.userId, "ENDED");
    await assign(owner.businessId, owner.userId, shiftId, deactivated.userId, "ACTIVE");
    const otherShift = await openShift(owner.businessId, owner.userId, null, "SOUTH");
    await assign(owner.businessId, owner.userId, otherShift, elsewhere.userId, "ACTIVE");

    const owned = await listEmployees({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(owned.outcome, "listed");
    assert.deepEqual(emails(owned), [
      owner.email,
      supervisor.email,
      receptionist.email,
      active.email,
      paused.email,
      ended.email,
      deactivated.email,
      elsewhere.email,
    ].sort());
    assert.equal(emails(owned).includes(far.email), false);
    const ownerRow = row(owned, owner.email);
    assert.equal(ownerRow.role, "Owner");
    assert.equal(ownerRow.profile, null);
    assert.equal(ownerRow.deactivated, false);
    const supervisorRow = row(owned, supervisor.email);
    assert.equal(supervisorRow.role, "Supervisor");
    assert.equal(supervisorRow.profile.kind, "supervisor");
    assert.equal(supervisorRow.profile.employeeNumber, "SUP-44");
    assert.equal(supervisorRow.profile.supervisorStatus, "ACTIVE");
    const receptionRow = row(owned, receptionist.email);
    assert.equal(receptionRow.profile.kind, "receptionist");
    assert.equal(receptionRow.profile.employeeNumber, "HIDE-RECEPTION");
    assert.equal(receptionRow.profile.receptionLocation, "Front desk");
    const activeRow = row(owned, active.email);
    assert.equal(activeRow.userId, active.userId);
    assert.equal(activeRow.profile.kind, "cleaner");
    assert.equal(activeRow.profile.employeeNumber, "SHOW-CLEANER");
    assert.equal(activeRow.profile.employmentStatus, "ACTIVE");
    assert.equal(activeRow.profile.emergencyContactPhone, visiblePhone);
    assert.equal(activeRow.profile.startDate, "2026-12-01");
    assert.equal(activeRow.deactivated, false);
    assert.equal(row(owned, deactivated.email).deactivated, true);
    const ownedText = JSON.stringify(owned);
    assert.equal(ownedText.includes("FAR-CLEANER"), false);
    assert.equal(ownedText.includes(password), false);
    assert.equal(ownedText.includes("passwordHash"), false);

    const supervised = await listEmployees({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
    });
    assert.equal(supervised.outcome, "listed");
    assert.deepEqual(emails(supervised), [active.email, paused.email, deactivated.email].sort());
    assert.equal(row(supervised, active.email).profile.employeeNumber, "SHOW-CLEANER");
    assert.equal(row(supervised, deactivated.email).deactivated, true);
    const supervisedText = JSON.stringify(supervised);
    assert.equal(supervisedText.includes("HIDE-RECEPTION"), false);
    assert.equal(supervisedText.includes("OTHER-SITE"), false);
    assert.equal(supervisedText.includes("ENDED-CLEANER"), false);
    assert.equal(supervisedText.includes("SUP-44"), false);
    assert.equal(supervisedText.includes("FAR-CLEANER"), false);
    assert.equal(supervisedText.includes(hiddenPhone), false);
    assert.equal(supervisedText.includes(visiblePhone), true);
    assert.equal(supervisedText.includes(password), false);

    assert.deepEqual(
      await listEmployees({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await listEmployees({
        sessionId: active.sessionId,
        membershipId: active.membershipId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await listEmployees({
        sessionId: owner.sessionId,
        membershipId: other.membershipId,
      }),
      { error: "session" },
    );

    const closed = await withSubscription(owner, { status: "past_due" }, () =>
      listEmployees({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
      }),
    );
    assert.deepEqual(closed, { error: "subscription" });
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await listEmployees({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/employees",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/employees",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        businessId: other.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.body.includes("SHOW-CLEANER"), true);
    assert.equal(posted.body.includes("HIDE-RECEPTION"), false);
    assert.equal(posted.body.includes("FAR-CLEANER"), false);
    assert.equal(posted.body.includes("passwordHash"), false);
    assert.equal(posted.body.includes(password), false);
    await app.close();
  });
});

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
  return {
    email,
    userId: userId(email),
    sessionId: signedIn.sessionId,
    membershipId: signedIn.membershipId,
    businessId: stored.businessId,
    subscriptionId: stored.id,
  };
}

async function addPerson(businessId, role, name, profile) {
  const email = uniqueEmail(name.toLowerCase().replaceAll(" ", "-"));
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
      data: {
        userId: user.id,
        businessId,
        role,
        ...(profile.deactivated === true ? { deactivatedAt: new Date() } : {}),
      },
      select: { id: true },
    });
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({
        data: {
          businessId,
          userId: user.id,
          employeeNumber: profile.employeeNumber,
          employmentStatus: profile.employmentStatus,
          emergencyContactPhone: profile.emergencyContactPhone ?? null,
          ...(profile.startDate === true ? { startDate: new Date("2026-12-01T00:00:00.000Z") } : {}),
        },
      });
    }
    if (role === "SUPERVISOR") {
      await tx.supervisorProfile.create({
        data: {
          businessId,
          userId: user.id,
          employeeNumber: profile.employeeNumber,
          supervisorStatus: profile.supervisorStatus,
        },
      });
    }
    if (role === "RECEPTIONIST") {
      await tx.receptionistProfile.create({
        data: {
          businessId,
          userId: user.id,
          employeeNumber: profile.employeeNumber,
          receptionLocation: profile.receptionLocation,
        },
      });
    }
    return created.id;
  });
  if (profile.deactivated === true) {
    return { userId: user.id, email, membershipId, sessionId: null };
  }
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, email, membershipId, sessionId: opened.sessionId };
}

function openShift(businessId, ownerUserId, supervisorUserId, siteCode) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const site = await tx.site.create({
      data: {
        businessId,
        siteCode,
        siteName: `${siteCode} site`,
        addressLine1: "1 North Street",
        suburb: "Adelaide",
        state: "SA",
        postcode: "5000",
        country: "Australia",
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
        supervisorId: supervisorUserId,
        createdByUserId: ownerUserId,
      },
      select: { id: true },
    });
    const shift = await tx.shiftSchedule.create({
      data: {
        siteId: site.id,
        shiftName: "Morning",
        expectedDurationMinutes: 180,
        effectiveFrom: new Date("2026-12-01T00:00:00.000Z"),
        status: "ACTIVE",
        createdByUserId: ownerUserId,
      },
      select: { id: true },
    });
    return shift.id;
  });
}

function assign(businessId, ownerUserId, shiftId, cleanerUserId, assignmentStatus) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.siteAssignment.create({
      data: {
        shiftScheduleId: shiftId,
        cleanerUserId,
        startDate: new Date("2026-12-01T00:00:00.000Z"),
        assignmentStatus,
        createdByUserId: ownerUserId,
      },
    }),
  );
}

async function withSubscription(owner, data, run) {
  await storeSubscription(owner.businessId, owner.subscriptionId, data);
  try {
    return await run();
  } finally {
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });
  }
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
  return `emp006-${label}-${randomUUID()}@example.test`;
}

function emails(result) {
  return result.employees.map((employee) => employee.email).sort();
}

function row(result, email) {
  return result.employees.find((employee) => employee.email === email);
}

function userId(email) {
  return adminValue(`SELECT id::text FROM "User" WHERE lower(email) = lower('${email}')`);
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp006-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (
      SELECT sch.id FROM "ShiftSchedule" sch
      JOIN "Site" s ON s.id = sch."siteId"
      WHERE s."businessId" = ANY(businesses)
    );
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (
      SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)
    );
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Invitation" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "ReceptionistProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  UPDATE "User" SET "createdByUserId" = NULL WHERE "createdByUserId" = ANY(ids);
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'emp006-%@example.test') THEN
    RAISE EXCEPTION 'emp006 users remain';
  END IF;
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
