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
const { acceptInvitation } = await import("../dist/accept-invitation.js");
const { buildApp } = await import("../dist/app.js");
const { changeEmployeeRole } = await import("../dist/change-employee-role.js");
const { resetInvitationDelivery, setInvitationDelivery } = await import("../dist/invitation-mail.js");
const { listEmployees } = await import("../dist/list-employees.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  resetInvitationDelivery();
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp008-%@example.test'`),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("role change by invitation", { concurrency: 1, timeout: 120000 }, () => {
  it("invites a new role without overwriting the current row", async () => {
    const messages = [];
    setInvitationDelivery((message) => {
      messages.push(message);
    });
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const casey = await addPerson(owner.businessId, "CLEANER", "Casey Cleaner");
    const heldSupervisor = await addRole(casey.userId, owner.businessId, "SUPERVISOR", true);
    const awayCleaner = await addRole(casey.userId, away.businessId, "CLEANER", false);
    const sam = await addPerson(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const listed = await listEmployees({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(row(listed, casey.email, "Cleaner").canChangeRole, true);
    assert.equal(row(listed, casey.email, "Supervisor").canChangeRole, false);
    assert.equal(row(listed, owner.email, "Owner").canChangeRole, false);

    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: sam.sessionId,
        membershipId: sam.membershipId,
        roleId: casey.membershipId,
        invitedRole: "RECEPTIONIST",
        deactivateCurrent: false,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        invitedRole: "CLEANER",
        deactivateCurrent: false,
      }),
      { error: "role" },
    );
    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        invitedRole: "SUPERVISOR",
        deactivateCurrent: false,
      }),
      { error: "role" },
    );
    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: owner.membershipId,
        invitedRole: "RECEPTIONIST",
        deactivateCurrent: false,
      }),
      { error: "role" },
    );
    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: awayCleaner,
        invitedRole: "RECEPTIONIST",
        deactivateCurrent: false,
      }),
      { error: "role" },
    );
    assert.equal(invitationCount(owner.businessId, casey.email), 0);
    assert.equal(roleText(casey.membershipId), "CLEANER|");
    assert.match(roleText(heldSupervisor), /SUPERVISOR\|.+/);
    assert.equal(roleCount(casey.userId, owner.businessId), 2);

    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        invitedRole: "RECEPTIONIST",
        deactivateCurrent: false,
      }),
      { outcome: "invited" },
    );
    const token = new URL(messages.at(-1).link).searchParams.get("token");
    const invitation = invitationRow(owner.businessId, casey.email, "RECEPTIONIST");
    assert.equal(invitation.status, "PENDING");
    assert.equal(roleText(casey.membershipId), "CLEANER|");
    assert.equal(roleCount(casey.userId, owner.businessId), 2);
    assert.equal(userCount(casey.email), 1);
    assert.equal(outboxCount(invitation.id), 0);
    const audit = auditText(invitation.id, "ROLE_CHANGE_INVITED");
    assert.match(audit, /RECEPTIONIST/);
    assert.match(audit, /CLEANER/);
    assert.equal(audit.includes(token), false);
    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: casey.membershipId,
        invitedRole: "RECEPTIONIST",
        deactivateCurrent: true,
      }),
      { error: "invitation" },
    );
    assert.equal(roleText(casey.membershipId), "CLEANER|");

    assert.deepEqual(
      await acceptInvitation({ token, name: "Casey Cleaner", password }),
      { outcome: "accepted" },
    );
    assert.equal(roleCount(casey.userId, owner.businessId), 3);
    assert.equal(roleText(casey.membershipId), "CLEANER|");
    assert.match(roleText(heldSupervisor), /SUPERVISOR\|.+/);
    assert.equal(roleCount(casey.userId, away.businessId), 1);
    assert.equal(userCount(casey.email), 1);
    assert.equal(accountStatus(casey.email), "ACTIVE");

    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: sam.membershipId,
        invitedRole: "CLEANER",
        deactivateCurrent: true,
      }),
      { outcome: "invited" },
    );
    const samToken = new URL(messages.at(-1).link).searchParams.get("token");
    assert.match(roleText(sam.membershipId), /SUPERVISOR\|.+/);
    assert.equal(roleCount(sam.userId, owner.businessId), 1);
    assert.deepEqual(
      await acceptInvitation({ token: samToken, name: "Sam Supervisor", password }),
      { outcome: "accepted" },
    );
    assert.equal(roleCount(sam.userId, owner.businessId), 2);
    assert.match(roleText(sam.membershipId), /SUPERVISOR\|.+/);
    assert.equal(userCount(sam.email), 1);

    setInvitationDelivery(() => {
      throw new Error("sk_test_secret");
    });
    const rita = await addPerson(owner.businessId, "RECEPTIONIST", "Rita Reception");
    assert.deepEqual(
      await changeEmployeeRole({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: rita.membershipId,
        invitedRole: "CLEANER",
        deactivateCurrent: false,
      }),
      { outcome: "invited", mail: "unsent" },
    );
    const unsent = invitationRow(owner.businessId, rita.email, "CLEANER");
    assert.equal(unsent.status, "PENDING");
    assert.equal(unsent.emailSentAt, "");
    assert.equal(roleText(rita.membershipId), "RECEPTIONIST|");
    assert.equal(auditText(unsent.id, "ROLE_CHANGE_INVITED").includes("sk_test"), false);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/employees/change-role",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    setInvitationDelivery((message) => {
      messages.push(message);
    });
    const posted = await app.inject({
      method: "POST",
      url: "/employees/change-role",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        roleId: rita.membershipId,
        invitedRole: "SUPERVISOR",
        deactivateCurrent: false,
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "invited" });
    assert.equal(posted.body.includes("token"), false);
    assert.equal(invitationRow(owner.businessId, rita.email, "SUPERVISOR").role, "SUPERVISOR");
    assert.equal(roleText(rita.membershipId), "RECEPTIONIST|");
    assert.equal(roleCount(rita.userId, away.businessId), 0);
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
  const membershipId = await addRole(user.id, businessId, role, false);
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, email, membershipId, sessionId: opened.sessionId };
}

function addRole(personId, businessId, role, deactivated) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: {
        userId: personId,
        businessId,
        role,
        ...(deactivated ? { deactivatedAt: new Date() } : {}),
      },
      select: { id: true },
    });
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({
        data: { businessId, userId: personId, employmentStatus: "ACTIVE" },
      });
    }
    if (role === "SUPERVISOR") {
      await tx.supervisorProfile.create({
        data: { businessId, userId: personId, supervisorStatus: "ACTIVE" },
      });
    }
    if (role === "RECEPTIONIST") {
      await tx.receptionistProfile.create({
        data: { businessId, userId: personId },
      });
    }
    return created.id;
  });
}

function row(result, email, role) {
  return result.employees.find((employee) => employee.email === email && employee.role === role);
}

function roleText(roleId) {
  return adminValue(
    `SELECT role::text || '|' || coalesce("deactivatedAt"::text, '') FROM "UserRole" WHERE id = '${roleId}'`,
  );
}

function roleCount(personId, businessId) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "UserRole" WHERE "userId" = '${personId}' AND "businessId" = '${businessId}'`,
    ),
  );
}

function invitationCount(businessId, email) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}')`,
    ),
  );
}

function invitationRow(businessId, email, role) {
  const output = adminValue(
    `SELECT id || '|' || status::text || '|' || "invitedRole"::text || '|' || coalesce("emailSentAt"::text, '') FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}') AND "invitedRole" = '${role}' ORDER BY "createdAt" DESC LIMIT 1`,
  );
  const [id, status, invitedRole, emailSentAt] = output.split("|");
  return { id, status, role: invitedRole, emailSentAt };
}

function outboxCount(invitationId) {
  return Number(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "entityId" = '${invitationId}'`));
}

function auditText(entityId, action) {
  return adminValue(
    `SELECT action || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${entityId}' AND action = '${action}'`,
  );
}

function accountStatus(email) {
  return adminValue(`SELECT "accountStatus"::text FROM "User" WHERE lower(email) = lower('${email}')`);
}

function userCount(email) {
  return Number(adminValue(`SELECT count(*) FROM "User" WHERE lower(email) = lower('${email}')`));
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
  return `emp008-${label}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp008-%@example.test';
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
