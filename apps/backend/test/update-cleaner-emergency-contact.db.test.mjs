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
const { updateCleanerEmergencyContact } = await import("../dist/update-cleaner-emergency-contact.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp007-%@example.test'`),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("cleaner emergency contact", { concurrency: 1, timeout: 120000 }, () => {
  it("lets the owner change a cleaner emergency contact in that business", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const supervisor = await addPerson(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const casey = await addPerson(owner.businessId, "CLEANER", "Casey Cleaner");
    const awayCleaner = await addRole(casey.userId, away.businessId, "CLEANER");
    const before = profileRow(owner.businessId, casey.userId);
    assert.equal(before.employeeNumber, "C-7");
    assert.equal(before.employmentStatus, "ACTIVE");
    assert.equal(before.startDate, "2026-01-02");
    assert.equal(before.endDate, "2026-06-03");

    const listed = await listEmployees({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(row(listed, casey.email, "Cleaner").canEditEmergencyContact, true);
    assert.equal(row(listed, owner.email, "Owner").canEditEmergencyContact, false);
    assert.equal(row(listed, supervisor.email, "Supervisor").canEditEmergencyContact, false);

    assert.deepEqual(
      await updateCleanerEmergencyContact({
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        roleId: casey.membershipId,
        emergencyContactName: "Pat",
        emergencyContactPhone: "0400000000",
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await updateCleanerEmergencyContact({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: supervisor.membershipId,
        emergencyContactName: "Pat",
        emergencyContactPhone: "0400000000",
      }),
      { error: "role" },
    );
    assert.deepEqual(
      await updateCleanerEmergencyContact({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: awayCleaner,
        emergencyContactName: "Pat",
        emergencyContactPhone: "0400000000",
      }),
      { error: "role" },
    );
    assert.equal(profileRow(owner.businessId, casey.userId).emergencyContactName, "");
    assert.equal(supervisorStatus(owner.businessId, supervisor.userId), "ACTIVE");
    assert.equal(profileRow(away.businessId, casey.userId).emergencyContactName, "");

    assert.deepEqual(
      await updateCleanerEmergencyContact({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        emergencyContactName: "  Pat Contact  ",
        emergencyContactPhone: " 0400111222 ",
      }),
      { outcome: "updated" },
    );
    const saved = profileRow(owner.businessId, casey.userId);
    assert.equal(saved.emergencyContactName, "Pat Contact");
    assert.equal(saved.emergencyContactPhone, "0400111222");
    assert.equal(saved.employeeNumber, "C-7");
    assert.equal(saved.employmentStatus, "ACTIVE");
    assert.equal(saved.startDate, "2026-01-02");
    assert.equal(saved.endDate, "2026-06-03");
    assert.equal(userId(casey.email), casey.userId);
    assert.equal(roleName(casey.membershipId), "CLEANER");
    const audit = auditText(casey.userId);
    assert.match(audit, /CLEANER_EMERGENCY_CONTACT_UPDATED/);
    assert.match(audit, /Pat Contact/);
    assert.equal(audit.includes("C-7"), false);
    assert.equal(profileRow(away.businessId, casey.userId).emergencyContactName, "");

    const closed = await withSubscription(owner, { status: "past_due" }, () =>
      updateCleanerEmergencyContact({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        emergencyContactName: "Later",
        emergencyContactPhone: "0400",
      }),
    );
    assert.deepEqual(closed, { error: "subscription" });
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await updateCleanerEmergencyContact({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        emergencyContactName: "Later",
        emergencyContactPhone: "0400",
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    assert.equal(profileRow(owner.businessId, casey.userId).emergencyContactName, "Pat Contact");

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/employees/emergency-contact",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    const posted = await app.inject({
      method: "POST",
      url: "/employees/emergency-contact",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        businessId: away.businessId,
        employeeNumber: "CHANGED",
        employmentStatus: "LEFT",
        startDate: "2020-01-01",
        endDate: "2020-02-01",
        role: "SUPERVISOR",
        emergencyContactName: "",
        emergencyContactPhone: "",
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "updated" });
    const cleared = profileRow(owner.businessId, casey.userId);
    assert.equal(cleared.emergencyContactName, "");
    assert.equal(cleared.emergencyContactPhone, "");
    assert.equal(cleared.employeeNumber, "C-7");
    assert.equal(cleared.employmentStatus, "ACTIVE");
    assert.equal(cleared.startDate, "2026-01-02");
    assert.equal(cleared.endDate, "2026-06-03");
    assert.equal(roleName(casey.membershipId), "CLEANER");
    const tooLong = await app.inject({
      method: "POST",
      url: "/employees/emergency-contact",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        emergencyContactName: "Pat",
        emergencyContactPhone: "1".repeat(31),
      },
    });
    assert.equal(tooLong.statusCode, 400);
    assert.deepEqual(tooLong.json(), { error: "contact" });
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

async function addPerson(businessId, role, name) {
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
  const membershipId = await addRole(user.id, businessId, role);
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, email, membershipId, sessionId: opened.sessionId };
}

function addRole(userId, businessId, role) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId, businessId, role },
      select: { id: true },
    });
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({
        data: {
          businessId,
          userId,
          employeeNumber: "C-7",
          employmentStatus: "ACTIVE",
          startDate: new Date("2026-01-02T00:00:00.000Z"),
          endDate: new Date("2026-06-03T00:00:00.000Z"),
        },
      });
    }
    if (role === "SUPERVISOR") {
      await tx.supervisorProfile.create({
        data: { businessId, userId, employeeNumber: "S-7", supervisorStatus: "ACTIVE" },
      });
    }
    return created.id;
  });
}

function row(result, email, role) {
  return result.employees.find((employee) => employee.email === email && employee.role === role);
}

function profileRow(businessId, userId) {
  const output = adminValue(
    `SELECT coalesce("employeeNumber", '') || '|' || "employmentStatus" || '|' || coalesce("startDate"::text, '') || '|' || coalesce("endDate"::text, '') || '|' || coalesce("emergencyContactName", '') || '|' || coalesce("emergencyContactPhone", '') FROM "CleanerProfile" WHERE "businessId" = '${businessId}' AND "userId" = '${userId}'`,
  );
  const [employeeNumber, employmentStatus, startDate, endDate, emergencyContactName, emergencyContactPhone] =
    output.split("|");
  return { employeeNumber, employmentStatus, startDate, endDate, emergencyContactName, emergencyContactPhone };
}

function supervisorStatus(businessId, userId) {
  return adminValue(
    `SELECT "supervisorStatus" FROM "SupervisorProfile" WHERE "businessId" = '${businessId}' AND "userId" = '${userId}'`,
  );
}

function roleName(roleId) {
  return adminValue(`SELECT role::text FROM "UserRole" WHERE id = '${roleId}'`);
}

function auditText(userId) {
  return adminValue(
    `SELECT action || '|' || coalesce("beforeData"::text, '') || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${userId}' AND action = 'CLEANER_EMERGENCY_CONTACT_UPDATED'`,
  );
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
  return `emp007-${label}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp007-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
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
