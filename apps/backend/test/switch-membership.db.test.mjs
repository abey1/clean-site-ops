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
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { listSessionMemberships, signIn, switchMembership } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'bus005-%@example.test'`),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("business and role switch", { concurrency: 1, timeout: 120000 }, () => {
  it("keeps the same session and rechecks the selected membership", async () => {
    const home = await openBusiness("home", "Home Cleaning Pty Ltd");
    const away = await openBusiness("away", "Away Cleaning Pty Ltd");
    const casey = await addPerson(home.businessId, "CLEANER", "Casey Cleaner");
    const awayRole = await addRole(casey.userId, away.businessId, "SUPERVISOR");
    const homeSignIn = await signIn({
      email: casey.email,
      password,
      membershipId: casey.membershipId,
    });
    assert.equal(homeSignIn.outcome, "signed-in");
    if (homeSignIn.outcome !== "signed-in") return;
    const listed = await listSessionMemberships({ sessionId: homeSignIn.sessionId });
    assert.equal(listed.outcome, "listed");
    if (listed.outcome !== "listed") return;
    assert.equal(listed.memberships.length, 2);
    assert.equal(listed.memberships.every((membership) => membership.selectable), true);

    const switched = await switchMembership({
      sessionId: homeSignIn.sessionId,
      membershipId: awayRole,
    });
    assert.equal(switched.outcome, "signed-in");
    if (switched.outcome !== "signed-in") return;
    assert.equal(switched.sessionId, homeSignIn.sessionId);
    assert.equal(switched.membershipId, awayRole);
    assert.equal(switched.role, "Supervisor");
    assert.equal(switched.businessName, "Away Cleaning Pty Ltd");
    assert.equal(switched.access, "operations");
    assert.equal(sessionCount(casey.userId), 1);

    await storeSubscription(away.businessId, away.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await switchMembership({
        sessionId: homeSignIn.sessionId,
        membershipId: awayRole,
      }),
      { error: "selection" },
    );
    await storeSubscription(away.businessId, away.subscriptionId, { status: "active" });
    await withBusinessContext(verifiedBusinessId(home.businessId), (tx) =>
      tx.business.update({ where: { id: home.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await switchMembership({
        sessionId: homeSignIn.sessionId,
        membershipId: casey.membershipId,
      }),
      { error: "selection" },
    );
    const ownerHome = await signIn({ email: home.email, password });
    assert.equal(ownerHome.outcome, "signed-in");
    if (ownerHome.outcome !== "signed-in") return;
    await addRole(ownerHomeUser(home.email), away.businessId, "RECEPTIONIST");
    const ownerAgain = await signIn({
      email: home.email,
      password,
      membershipId: ownerHome.membershipId,
    });
    assert.equal(ownerAgain.outcome, "signed-in");
    if (ownerAgain.outcome !== "signed-in") return;
    const ownerSwitched = await switchMembership({
      sessionId: ownerAgain.sessionId,
      membershipId: ownerHome.membershipId,
    });
    assert.equal(ownerSwitched.outcome, "signed-in");
    if (ownerSwitched.outcome !== "signed-in") return;
    assert.equal(ownerSwitched.access, "owner-limited");
    assert.equal(ownerSwitched.businessInactive, true);
    assert.equal(ownerSwitched.sessionId, ownerAgain.sessionId);

    await withBusinessContext(verifiedBusinessId(home.businessId), (tx) =>
      tx.userRole.update({
        where: { id: casey.membershipId },
        data: { deactivatedAt: new Date() },
      }),
    );
    assert.deepEqual(
      await switchMembership({
        sessionId: homeSignIn.sessionId,
        membershipId: casey.membershipId,
      }),
      { error: "selection" },
    );
    assert.equal(sessionCount(casey.userId), 1);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/session/switch",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    const posted = await app.inject({
      method: "POST",
      url: "/session/switch",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: homeSignIn.sessionId,
        membershipId: awayRole,
        businessId: home.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.json().sessionId, homeSignIn.sessionId);
    assert.equal(posted.json().role, "Supervisor");
    assert.equal(posted.json().businessName, "Away Cleaning Pty Ltd");
    await app.close();
  });
});

async function openBusiness(label, legalName) {
  const email = uniqueEmail(label);
  const created = await registerOwner({
    plan: "BASIC",
    name: "Ada Owner",
    email,
    password,
    legalName,
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  });
  assert.equal(created.outcome, "registered");
  const opened = await signIn({ email, password });
  assert.equal(opened.outcome, "signed-in");
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  return { email, businessId: stored.businessId, subscriptionId: stored.id };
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
  return { userId: user.id, email, membershipId };
}

function addRole(personId, businessId, role) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId: personId, businessId, role },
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

function ownerHomeUser(email) {
  return adminValue(`SELECT id::text FROM "User" WHERE lower(email) = lower('${email}')`);
}

function sessionCount(personId) {
  return Number(adminValue(`SELECT count(*) FROM "AuthSession" WHERE "userId" = '${personId}'`));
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

function uniqueEmail(label) {
  return `bus005-${label}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'bus005-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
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
