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
const { assignSiteSupervisor, listSiteSupervisors } = await import("../dist/assign-site-supervisor.js");
const { listSites } = await import("../dist/list-sites.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'site005-%@example.test'`),
  );
  const sites = Number(
    adminValue(
      `SELECT count(*) FROM "Site" s JOIN "Business" b ON b.id = s."businessId" WHERE b."businessEmail" ILIKE 'office-site005-%@example.test'`,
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

describe("site supervisor", { concurrency: 1, timeout: 120000 }, () => {
  it("lets the owner point a site at an active supervisor in the business", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const sid = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const away = await openBusiness("away");
    const awaySupervisor = await addStaff(away.businessId, "SUPERVISOR", "Away Supervisor");
    const north = await addSite(owner.businessId, owner.userId, {
      siteCode: "ND-1",
      siteName: "North Depot",
      status: "ACTIVE",
      supervisorId: null,
    });
    const awaySite = await addSite(away.businessId, away.userId, {
      siteCode: "AW-1",
      siteName: "Away Depot",
      status: "ACTIVE",
      supervisorId: null,
    });

    const choices = await listSiteSupervisors({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(choices.outcome, "listed");
    assert.deepEqual(
      choices.supervisors.map((supervisor) => supervisor.name),
      ["Sam Supervisor", "Sid Supervisor"],
    );
    assert.equal(choices.supervisors[0].email, sam.email);
    assert.equal(choices.supervisors[0].assignedSiteCount, 0);
    assert.equal(choices.assigned, null);
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: "not-a-person",
      }),
      { error: "supervisor" },
    );
    assert.equal(supervisorId(north.id), "");

    const assigned = await assignSiteSupervisor({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      supervisorUserId: sam.userId,
      businessId: away.businessId,
    });
    assert.deepEqual(assigned, {
      outcome: "assigned",
      supervisorName: "Sam Supervisor",
      supervisorEmail: sam.email,
      replaced: false,
    });
    assert.equal(supervisorId(north.id), sam.userId);
    assert.equal(siteCode(north.id), "ND-1");
    assert.equal(auditCount(north.id), 1);
    assert.equal(auditText(north.id).includes("none"), true);
    assert.equal(auditText(north.id).includes(sam.userId), true);
    assert.equal(supervisorId(awaySite.id), "");

    const ownerList = await listSites({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(ownerList.outcome, "listed");
    assert.equal(JSON.stringify(ownerList).includes(sam.userId), false);
    assert.equal(
      ownerList.sites.find((site) => site.siteCode === "ND-1").supervisorName,
      "Sam Supervisor",
    );
    const samList = await listSites({ sessionId: sam.sessionId, membershipId: sam.membershipId });
    assert.deepEqual(samList.sites.map((site) => site.siteCode), ["ND-1"]);
    const sidList = await listSites({ sessionId: sid.sessionId, membershipId: sid.membershipId });
    assert.deepEqual(sidList.sites.map((site) => site.siteCode), []);

    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: sid.userId,
        expectedSupervisorUserId: sam.userId,
      }),
      {
        outcome: "assigned",
        supervisorName: "Sid Supervisor",
        supervisorEmail: sid.email,
        replaced: true,
      },
    );
    assert.equal(supervisorId(north.id), sid.userId);
    assert.equal(auditCount(north.id, "SITE_SUPERVISOR_SET"), 1);
    assert.equal(auditCount(north.id, "SITE_SUPERVISOR_REPLACED"), 1);
    const samAfterReplace = await listSites({ sessionId: sam.sessionId, membershipId: sam.membershipId });
    assert.deepEqual(samAfterReplace.sites.map((site) => site.siteCode), []);
    const sidAfterReplace = await listSites({ sessionId: sid.sessionId, membershipId: sid.membershipId });
    assert.deepEqual(sidAfterReplace.sites.map((site) => site.siteCode), ["ND-1"]);
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: sam.userId,
        expectedSupervisorUserId: sam.userId,
      }),
      { error: "conflict" },
    );
    assert.equal(supervisorId(north.id), sid.userId);

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.userRole.update({
        where: { id: sid.membershipId },
        data: { deactivatedAt: new Date() },
      }),
    );
    const afterDeactivate = await listSiteSupervisors({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.deepEqual(
      afterDeactivate.supervisors.map((supervisor) => supervisor.name),
      ["Sam Supervisor"],
    );
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: sid.userId,
      }),
      { error: "supervisor" },
    );
    assert.equal(supervisorId(north.id), sid.userId);
    assert.equal(auditCount(north.id, "SITE_SUPERVISOR_SET"), 1);
    assert.equal(auditCount(north.id, "SITE_SUPERVISOR_REPLACED"), 1);
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: cleaner.userId,
      }),
      { error: "supervisor" },
    );
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: awaySupervisor.userId,
      }),
      { error: "supervisor" },
    );
    assert.equal(supervisorId(north.id), sid.userId);
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: sam.sessionId,
        membershipId: sam.membershipId,
        siteId: north.id,
        supervisorUserId: sam.userId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        siteId: north.id,
        supervisorUserId: sam.userId,
        expectedSupervisorUserId: sid.userId,
      }),
      {
        outcome: "assigned",
        supervisorName: "Sam Supervisor",
        supervisorEmail: sam.email,
        replaced: true,
      },
    );
    assert.equal(supervisorId(north.id), sam.userId);
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: cleaner.sessionId,
        membershipId: cleaner.membershipId,
        siteId: north.id,
        supervisorUserId: sid.userId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await listSiteSupervisors({
        sessionId: sam.sessionId,
        membershipId: sam.membershipId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: awaySite.id,
        supervisorUserId: sam.userId,
      }),
      { error: "site" },
    );
    assert.equal(supervisorId(awaySite.id), "");
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: randomUUID(),
        supervisorUserId: sam.userId,
      }),
      { error: "site" },
    );

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: sam.userId,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await assignSiteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: sam.userId,
      }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });
    assert.equal(supervisorId(north.id), sam.userId);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/supervisor",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/sites/supervisor",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
        supervisorUserId: sam.userId,
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), {
      outcome: "assigned",
      supervisorName: "Sam Supervisor",
      supervisorEmail: sam.email,
      replaced: false,
    });
    assert.equal(posted.body.includes(away.businessId), false);
    assert.equal(supervisorId(north.id), sam.userId);
    const listedForSite = await app.inject({
      method: "POST",
      url: "/sites/supervisors",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
      },
    });
    assert.equal(listedForSite.statusCode, 200);
    assert.equal(listedForSite.json().assigned.email, sam.email);
    assert.equal(
      listedForSite.json().supervisors.some((supervisor) => supervisor.userId === sam.userId),
      false,
    );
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
  return `site005-${label}-${randomUUID()}@example.test`;
}

function supervisorId(siteId) {
  return adminValue(`SELECT coalesce("supervisorId"::text, '') FROM "Site" WHERE id = '${siteId}'`);
}

function siteCode(siteId) {
  return adminValue(`SELECT "siteCode" FROM "Site" WHERE id = '${siteId}'`);
}

function auditCount(siteId, action = "SITE_SUPERVISOR_SET") {
  return Number(
    adminValue(
      `SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${siteId}' AND action = '${action}'`,
    ),
  );
}

function auditText(siteId) {
  return adminValue(
    `SELECT coalesce("beforeData"::text, '') || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${siteId}' AND action = 'SITE_SUPERVISOR_SET'`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'site005-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (
      SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses)
    );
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
