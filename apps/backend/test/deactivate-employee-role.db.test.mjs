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
const { issueAccessToken } = await import("../dist/access-token.js");
const { authorizeOperationalAccess } = await import("../dist/authorize-operation.js");
const { buildApp } = await import("../dist/app.js");
const { deactivateEmployeeRole } = await import("../dist/deactivate-employee-role.js");
const { listEmployees } = await import("../dist/list-employees.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";
const signingKey = "emp009-signing-key";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp009-%@example.test'`),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("employee role deactivation", { concurrency: 1, timeout: 120000 }, () => {
  it("deactivates one role and leaves the account and every other role active", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const supervisor = await addPerson(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const casey = await addPerson(owner.businessId, "CLEANER", "Casey Cleaner");
    const homeSupervisor = await addRole(casey.userId, owner.businessId, "SUPERVISOR");
    const awayCleaner = await addRole(casey.userId, away.businessId, "CLEANER");
    const token = issueAccessToken(casey.sessionId, signingKey).token;
    assert.equal(
      (await authorizeOperationalAccess({
        accessToken: token,
        membershipId: casey.membershipId,
        signingKey,
      })).outcome,
      "allowed",
    );

    const closed = await withSubscription(owner, { status: "past_due" }, () =>
      deactivateEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
      }),
    );
    assert.deepEqual(closed, { error: "subscription" });
    assert.equal(deactivatedAt(casey.membershipId), "");

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await deactivateEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    assert.equal(deactivatedAt(casey.membershipId), "");

    assert.deepEqual(
      await deactivateEmployeeRole({
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        roleId: casey.membershipId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await deactivateEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: owner.membershipId,
      }),
      { error: "role" },
    );
    assert.equal(deactivatedAt(owner.membershipId), "");
    assert.deepEqual(
      await deactivateEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: awayCleaner,
      }),
      { error: "role" },
    );
    assert.equal(deactivatedAt(awayCleaner), "");

    const when = new Date();
    assert.deepEqual(
      await deactivateEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        now: when,
      }),
      { outcome: "deactivated" },
    );
    const stamped = deactivatedAt(casey.membershipId);
    assert.ok(Math.abs(Date.parse(stamped) - when.getTime()) < 1500);
    assert.equal(deactivatedAt(homeSupervisor), "");
    assert.equal(deactivatedAt(awayCleaner), "");
    assert.equal(accountStatus(casey.email), "ACTIVE");
    assert.equal(userCount(casey.email), 1);
    const audit = auditText(casey.membershipId);
    assert.match(audit, /ROLE_DEACTIVATED/);
    assert.match(audit, /CLEANER/);
    assert.equal(audit.includes(password), false);
    assert.deepEqual(
      await deactivateEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
      }),
      { error: "role" },
    );
    assert.equal(deactivatedAt(casey.membershipId), stamped);

    assert.deepEqual(
      await authorizeOperationalAccess({
        accessToken: token,
        membershipId: casey.membershipId,
        signingKey,
      }),
      { error: "session" },
    );
    assert.equal(
      (await authorizeOperationalAccess({
        accessToken: token,
        membershipId: homeSupervisor,
        signingKey,
      })).outcome,
      "allowed",
    );
    assert.equal(
      (await authorizeOperationalAccess({
        accessToken: token,
        membershipId: awayCleaner,
        signingKey,
      })).outcome,
      "allowed",
    );
    assert.deepEqual(
      await signIn({ email: casey.email, password, membershipId: casey.membershipId }),
      { error: "selection" },
    );
    const stillSupervisor = await signIn({
      email: casey.email,
      password,
      membershipId: homeSupervisor,
    });
    assert.equal(stillSupervisor.outcome, "signed-in");
    assert.equal(stillSupervisor.role, "Supervisor");

    const listed = await listEmployees({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(row(listed, casey.email, "Cleaner").deactivated, true);
    assert.equal(row(listed, casey.email, "Cleaner").canDeactivate, false);
    assert.equal(row(listed, casey.email, "Supervisor").deactivated, false);
    assert.equal(row(listed, casey.email, "Supervisor").canDeactivate, true);
    assert.equal(row(listed, owner.email, "Owner").canDeactivate, false);
    const supervised = await listEmployees({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
    });
    assert.equal(supervised.outcome, "listed");
    assert.equal(supervised.employees.every((employee) => employee.canDeactivate === false), true);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/employees/deactivate",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/employees/deactivate",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: homeSupervisor,
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "deactivated" });
    assert.equal(posted.body.includes(password), false);
    assert.notEqual(deactivatedAt(homeSupervisor), "");
    assert.equal(deactivatedAt(awayCleaner), "");
    assert.equal(accountStatus(casey.email), "ACTIVE");
    assert.deepEqual(
      await authorizeOperationalAccess({
        accessToken: token,
        membershipId: homeSupervisor,
        signingKey,
      }),
      { error: "session" },
    );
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
        data: { businessId, userId, employmentStatus: "ACTIVE" },
      });
    }
    if (role === "SUPERVISOR") {
      await tx.supervisorProfile.create({
        data: { businessId, userId, supervisorStatus: "ACTIVE" },
      });
    }
    return created.id;
  });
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
  return `emp009-${label}-${randomUUID()}@example.test`;
}

function row(result, email, role) {
  return result.employees.find((employee) => employee.email === email && employee.role === role);
}

function deactivatedAt(roleId) {
  return adminValue(
    `SELECT coalesce("deactivatedAt"::text, '') FROM "UserRole" WHERE id = '${roleId}'`,
  );
}

function accountStatus(email) {
  return adminValue(
    `SELECT "accountStatus"::text FROM "User" WHERE lower(email) = lower('${email}')`,
  );
}

function userCount(email) {
  return Number(adminValue(`SELECT count(*) FROM "User" WHERE lower(email) = lower('${email}')`));
}

function auditText(roleId) {
  return adminValue(
    `SELECT action || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${roleId}' AND action = 'ROLE_DEACTIVATED'`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp009-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'emp009-%@example.test') THEN
    RAISE EXCEPTION 'emp009 users remain';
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
