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
const { createSite } = await import("../dist/create-site.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'site001-%@example.test'`),
  );
  const sites = Number(
    adminValue(
      `SELECT count(*) FROM "Site" s JOIN "Business" b ON b.id = s."businessId" WHERE b."businessEmail" ILIKE 'office-site001-%@example.test'`,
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

describe("site creation", { concurrency: 1, timeout: 120000 }, () => {
  it("creates a site for the signed-in business and assigns a supervisor to a site they create", async () => {
    const owner = await openBusiness("owner");
    const supervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const away = await openBusiness("away");
    const assigned = await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.site.create({
        data: {
          businessId: owner.businessId,
          siteCode: "ASSIGNED",
          siteName: "Assigned depot",
          addressLine1: "1 Existing Street",
          suburb: "Adelaide",
          state: "SA",
          postcode: "5000",
          country: "Australia",
          timezone: "Australia/Adelaide",
          status: "ACTIVE",
          supervisorId: supervisor.userId,
          createdByUserId: owner.userId,
        },
        select: { id: true },
      }),
    );

    const created = await createSite({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteCode: "  nd-1  ",
      siteName: "  North Depot  ",
      addressLine1: "  10 North Street  ",
      addressLine2: "  Level 2  ",
      suburb: " Adelaide ",
      state: " SA ",
      postcode: " 5000 ",
      country: " Australia ",
      timezone: " Australia/Adelaide ",
      status: "ACTIVE",
      businessId: away.businessId,
      supervisorId: supervisor.userId,
    });
    assert.equal(created.outcome, "created");
    const row = siteRow(created.siteId);
    assert.equal(row.siteCode, "nd-1");
    assert.equal(row.siteName, "North Depot");
    assert.equal(row.addressLine1, "10 North Street");
    assert.equal(row.addressLine2, "Level 2");
    assert.equal(row.suburb, "Adelaide");
    assert.equal(row.state, "SA");
    assert.equal(row.postcode, "5000");
    assert.equal(row.country, "Australia");
    assert.equal(row.timezone, "Australia/Adelaide");
    assert.equal(row.status, "ACTIVE");
    assert.equal(row.supervisorId, "");
    assert.equal(row.createdByUserId, owner.userId);
    assert.equal(row.businessId, owner.businessId);
    assert.equal(siteCount(away.businessId), 0);
    const audit = auditText(created.siteId);
    assert.equal(audit.startsWith("SITE_CREATED|"), true);
    assert.equal(audit.includes("North Depot"), true);
    assert.equal(audit.includes(away.businessId), false);
    assert.equal(outboxCount(created.siteId), 0);
    assert.equal(authorisedCount(owner.businessId, supervisor.userId), 1);
    assert.equal(siteRow(assigned.id).supervisorId, supervisor.userId);

    const drafted = await createSite({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
      ...sampleSite("sv-2", "South Depot"),
      status: "DRAFT",
      supervisorId: supervisor.userId,
      businessId: away.businessId,
    });
    assert.equal(drafted.outcome, "created");
    const supervisorSite = siteRow(drafted.siteId);
    assert.equal(supervisorSite.status, "DRAFT");
    assert.equal(supervisorSite.supervisorId, supervisor.userId);
    assert.equal(supervisorSite.createdByUserId, supervisor.userId);
    assert.equal(supervisorSite.businessId, owner.businessId);
    assert.equal(authorisedCount(owner.businessId, supervisor.userId), 2);
    assert.equal(siteRow(assigned.id).supervisorId, supervisor.userId);

    const receptionistSite = await createSite({
      sessionId: receptionist.sessionId,
      membershipId: receptionist.membershipId,
      ...sampleSite("rc-3", "Reception desk"),
    });
    assert.equal(receptionistSite.outcome, "created");
    assert.equal(siteRow(receptionistSite.siteId).supervisorId, "");
    assert.deepEqual(
      await createSite({
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        ...sampleSite("sv-other", "Other supervisor site"),
        supervisorUserId: owner.userId,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await createSite({
        sessionId: cleaner.sessionId,
        membershipId: cleaner.membershipId,
        ...sampleSite("cl-4", "Cleaner cupboard"),
      }),
      { error: "forbidden" },
    );
    assert.equal(siteCount(owner.businessId), 4);

    assert.deepEqual(
      await createSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        ...sampleSite("ND-1", "Duplicate depot"),
      }),
      { error: "code" },
    );
    assert.deepEqual(
      await createSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        ...sampleSite("bad-zone", "Bad zone"),
        timezone: "Not/AZone",
      }),
      { error: "site" },
    );
    assert.deepEqual(
      await createSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        ...sampleSite("inactive-1", "Closed depot"),
        status: "INACTIVE",
      }),
      { error: "site" },
    );
    assert.equal(siteCount(owner.businessId), 4);

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await createSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        ...sampleSite("closed-1", "Closed business"),
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await createSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        ...sampleSite("late-1", "Late depot"),
      }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });
    assert.equal(siteCount(owner.businessId), 4);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/sites",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        ...sampleSite("http-1", "HTTP depot"),
        businessId: away.businessId,
        supervisorId: supervisor.userId,
      },
    });
    assert.equal(posted.statusCode, 200);
    const body = posted.json();
    assert.equal(body.outcome, "created");
    assert.equal(posted.body.includes(away.businessId), false);
    assert.equal(siteRow(body.siteId).businessId, owner.businessId);
    assert.equal(siteRow(body.siteId).supervisorId, "");
    assert.equal(siteCount(away.businessId), 0);
    await app.close();
  });
});

function sampleSite(siteCode, siteName) {
  return {
    siteCode,
    siteName,
    addressLine1: "10 North Street",
    suburb: "Adelaide",
    state: "SA",
    postcode: "5000",
    country: "Australia",
    timezone: "Australia/Adelaide",
    status: "ACTIVE",
  };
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
  assert.equal(signedIn.access, "operations");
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
  return `site001-${label}-${randomUUID()}@example.test`;
}

function siteRow(siteId) {
  const output = adminValue(
    `SELECT "siteCode" || '|' || "siteName" || '|' || "addressLine1" || '|' || coalesce("addressLine2", '') || '|' || suburb || '|' || state || '|' || postcode || '|' || country || '|' || timezone || '|' || status::text || '|' || coalesce("supervisorId"::text, '') || '|' || "createdByUserId" || '|' || "businessId" FROM "Site" WHERE id = '${siteId}'`,
  );
  const [
    siteCode,
    siteName,
    addressLine1,
    addressLine2,
    suburb,
    state,
    postcode,
    country,
    timezone,
    status,
    supervisorId,
    createdByUserId,
    businessId,
  ] = output.split("|");
  return {
    siteCode,
    siteName,
    addressLine1,
    addressLine2,
    suburb,
    state,
    postcode,
    country,
    timezone,
    status,
    supervisorId,
    createdByUserId,
    businessId,
  };
}

function siteCount(businessId) {
  return Number(adminValue(`SELECT count(*) FROM "Site" WHERE "businessId" = '${businessId}'`));
}

function authorisedCount(businessId, supervisorUserId) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Site" WHERE "businessId" = '${businessId}' AND "supervisorId" = '${supervisorUserId}'`,
    ),
  );
}

function auditText(siteId) {
  return adminValue(
    `SELECT action || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${siteId}' AND action = 'SITE_CREATED'`,
  );
}

function outboxCount(siteId) {
  return Number(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "entityId" = '${siteId}'`));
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'site001-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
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
