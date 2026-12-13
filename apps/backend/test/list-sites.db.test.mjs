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
const { listSites } = await import("../dist/list-sites.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'site002-%@example.test'`),
  );
  const sites = Number(
    adminValue(
      `SELECT count(*) FROM "Site" s JOIN "Business" b ON b.id = s."businessId" WHERE b."businessEmail" ILIKE 'office-site002-%@example.test'`,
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

describe("site list", { concurrency: 1, timeout: 120000 }, () => {
  it("shows every site to the owner and only assigned sites to a supervisor", async () => {
    const owner = await openBusiness("owner");
    const supervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const otherSupervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const away = await openBusiness("away");
    await addSite(owner.businessId, owner.userId, {
      siteCode: "AL-1",
      siteName: "Alpha Depot",
      addressLine2: "Level 2",
      status: "ACTIVE",
      supervisorId: supervisor.userId,
    });
    await addSite(owner.businessId, owner.userId, {
      siteCode: "ND-1",
      siteName: "North Depot",
      status: "DRAFT",
      supervisorId: null,
    });
    await addSite(owner.businessId, owner.userId, {
      siteCode: "WD-1",
      siteName: "West Depot",
      status: "INACTIVE",
      supervisorId: otherSupervisor.userId,
    });
    await addSite(away.businessId, away.userId, {
      siteCode: "AW-1",
      siteName: "Away Depot",
      status: "ACTIVE",
      supervisorId: null,
    });

    const listed = await listSites({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      businessId: away.businessId,
    });
    assert.equal(listed.outcome, "listed");
    assert.deepEqual(
      listed.sites.map((site) => site.siteCode),
      ["AL-1", "ND-1", "WD-1"],
    );
    assert.equal(listed.sites[0].siteName, "Alpha Depot");
    assert.equal(listed.sites[0].addressLine2, "Level 2");
    assert.equal(listed.sites[0].status, "ACTIVE");
    assert.equal(listed.sites[1].status, "DRAFT");
    assert.equal(listed.sites[1].addressLine2, null);
    assert.equal(listed.sites[2].status, "INACTIVE");
    assert.equal(JSON.stringify(listed).includes(supervisor.userId), false);
    assert.equal(JSON.stringify(listed).includes(away.businessId), false);
    assert.equal(JSON.stringify(listed).includes("Away Depot"), false);

    const assigned = await listSites({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
    });
    assert.equal(assigned.outcome, "listed");
    assert.deepEqual(assigned.sites.map((site) => site.siteCode), ["AL-1"]);
    const otherAssigned = await listSites({
      sessionId: otherSupervisor.sessionId,
      membershipId: otherSupervisor.membershipId,
    });
    assert.equal(otherAssigned.outcome, "listed");
    assert.deepEqual(otherAssigned.sites.map((site) => site.siteCode), ["WD-1"]);

    assert.deepEqual(
      await listSites({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await listSites({
        sessionId: cleaner.sessionId,
        membershipId: cleaner.membershipId,
      }),
      { error: "forbidden" },
    );

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await listSites({ sessionId: owner.sessionId, membershipId: owner.membershipId }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await listSites({ sessionId: owner.sessionId, membershipId: owner.membershipId }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/list",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/sites/list",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    const body = posted.json();
    assert.deepEqual(
      body.sites.map((site) => site.siteCode),
      ["AL-1", "ND-1", "WD-1"],
    );
    assert.equal(posted.body.includes(away.businessId), false);
    assert.equal(posted.body.includes(supervisor.userId), false);
    assert.equal(posted.body.includes("Away Depot"), false);
    await app.close();
  });
});

function addSite(businessId, createdByUserId, site) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.create({
      data: {
        businessId,
        siteCode: site.siteCode,
        siteName: site.siteName,
        addressLine1: "10 North Street",
        addressLine2: site.addressLine2 ?? null,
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
  const email = uniqueEmail(role.toLowerCase());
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
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({
        data: { businessId, userId: user.id, employmentStatus: "ACTIVE" },
      });
    }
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
  return `site002-${label}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'site002-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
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
