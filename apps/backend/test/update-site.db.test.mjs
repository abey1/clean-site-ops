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
const { signIn } = await import("../dist/sign-in.js");
const { updateSite } = await import("../dist/update-site.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'site003-%@example.test'`),
  );
  const sites = Number(
    adminValue(
      `SELECT count(*) FROM "Site" s JOIN "Business" b ON b.id = s."businessId" WHERE b."businessEmail" ILIKE 'office-site003-%@example.test'`,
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

describe("site update", { concurrency: 1, timeout: 120000 }, () => {
  it("updates address, contact, and site details for an authorised site", async () => {
    const owner = await openBusiness("owner");
    const supervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const otherSupervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const away = await openBusiness("away");
    const assigned = await addSite(owner.businessId, owner.userId, {
      siteCode: "AL-1",
      siteName: "Alpha Depot",
      supervisorId: supervisor.userId,
    });
    const open = await addSite(owner.businessId, owner.userId, {
      siteCode: "ND-1",
      siteName: "North Depot",
      supervisorId: null,
    });
    const awaySite = await addSite(away.businessId, away.userId, {
      siteCode: "AW-1",
      siteName: "Away Depot",
      supervisorId: null,
    });

    const saved = await updateSite({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: open.id,
      siteCode: "  nd-2  ",
      siteName: "  North Yard  ",
      clientName: "  North Client  ",
      addressLine1: "  20 Yard Road  ",
      addressLine2: "  ",
      suburb: " Glenelg ",
      state: " SA ",
      postcode: " 5045 ",
      country: " Australia ",
      siteContactName: " Pat Contact ",
      siteContactEmail: "  Pat.Contact@Example.Test  ",
      phone: " 0400111222 ",
      timezone: " Australia/Sydney ",
      accessInstructions: "  Use the side gate.  ",
      status: "INACTIVE",
      supervisorId: otherSupervisor.userId,
      businessId: away.businessId,
    });
    assert.deepEqual(saved, { outcome: "updated" });
    const row = siteRow(open.id);
    assert.equal(row.siteCode, "nd-2");
    assert.equal(row.siteName, "North Yard");
    assert.equal(row.clientName, "North Client");
    assert.equal(row.addressLine1, "20 Yard Road");
    assert.equal(row.addressLine2, "");
    assert.equal(row.suburb, "Glenelg");
    assert.equal(row.state, "SA");
    assert.equal(row.postcode, "5045");
    assert.equal(row.country, "Australia");
    assert.equal(row.contactName, "Pat Contact");
    assert.equal(row.contactEmail, "pat.contact@example.test");
    assert.equal(row.phone, "0400111222");
    assert.equal(row.timezone, "Australia/Sydney");
    assert.equal(row.accessInstructions, "Use the side gate.");
    assert.equal(row.status, "ACTIVE");
    assert.equal(row.supervisorId, "");
    assert.equal(row.businessId, owner.businessId);
    const audit = auditText(open.id);
    assert.equal(audit.includes("SITE_UPDATED"), true);
    assert.equal(audit.includes("North Depot"), true);
    assert.equal(audit.includes("North Yard"), true);
    assert.equal(audit.includes("INACTIVE"), false);
    assert.equal(outboxCount(open.id), 0);
    assert.equal(siteRow(awaySite.id).siteName, "Away Depot");

    assert.deepEqual(
      await updateSite({
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        siteId: assigned.id,
        ...sampleDetails("AL-1", "Alpha Depot"),
        phone: "0400999888",
        siteContactName: "Sam Desk",
        status: "INACTIVE",
        supervisorId: otherSupervisor.userId,
      }),
      { outcome: "updated" },
    );
    const assignedRow = siteRow(assigned.id);
    assert.equal(assignedRow.phone, "0400999888");
    assert.equal(assignedRow.contactName, "Sam Desk");
    assert.equal(assignedRow.status, "ACTIVE");
    assert.equal(assignedRow.supervisorId, supervisor.userId);

    assert.deepEqual(
      await updateSite({
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-2", "North Yard"),
      }),
      { error: "site" },
    );
    assert.equal(siteRow(open.id).siteName, "North Yard");
    assert.deepEqual(
      await updateSite({
        sessionId: otherSupervisor.sessionId,
        membershipId: otherSupervisor.membershipId,
        siteId: assigned.id,
        ...sampleDetails("AL-1", "Taken Depot"),
      }),
      { error: "site" },
    );
    assert.equal(siteRow(assigned.id).siteName, "Alpha Depot");
    assert.deepEqual(
      await updateSite({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-2", "Reception Depot"),
      }),
      { outcome: "updated" },
    );
    assert.equal(siteRow(open.id).siteName, "Reception Depot");
    assert.deepEqual(
      await updateSite({
        sessionId: cleaner.sessionId,
        membershipId: cleaner.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-2", "Cleaner Depot"),
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await updateSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: open.id,
        ...sampleDetails("AL-1", "Duplicate Yard"),
      }),
      { error: "code" },
    );
    assert.deepEqual(
      await updateSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-2", "North Yard"),
        siteContactEmail: "not-an-email",
      }),
      { error: "details" },
    );
    assert.equal(siteRow(open.id).siteName, "Reception Depot");

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await updateSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-2", "Closed Yard"),
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await updateSite({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-2", "Late Yard"),
      }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/update",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/sites/update",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: open.id,
        ...sampleDetails("nd-9", "HTTP Yard"),
        businessId: away.businessId,
        status: "INACTIVE",
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "updated" });
    const httpRow = siteRow(open.id);
    assert.equal(httpRow.siteCode, "nd-9");
    assert.equal(httpRow.siteName, "HTTP Yard");
    assert.equal(httpRow.status, "ACTIVE");
    assert.equal(httpRow.supervisorId, "");
    assert.equal(httpRow.businessId, owner.businessId);
    assert.equal(posted.body.includes(away.businessId), false);
    const blocked = await app.inject({
      method: "POST",
      url: "/sites/update",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        siteId: assigned.id,
        ...sampleDetails("AL-1", "Alpha Depot"),
        supervisorId: otherSupervisor.userId,
      },
    });
    assert.equal(blocked.statusCode, 403);
    assert.deepEqual(blocked.json(), { error: "forbidden" });
    assert.equal(siteRow(assigned.id).supervisorId, supervisor.userId);
    await app.close();
  });
});

function sampleDetails(siteCode, siteName) {
  return {
    siteCode,
    siteName,
    addressLine1: "10 North Street",
    suburb: "Adelaide",
    state: "SA",
    postcode: "5000",
    country: "Australia",
    timezone: "Australia/Adelaide",
  };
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
        status: "ACTIVE",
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
  return `site003-${label}-${randomUUID()}@example.test`;
}

function siteRow(siteId) {
  const output = adminValue(
    `SELECT "siteCode" || '|' || "siteName" || '|' || coalesce("clientName", '') || '|' || "addressLine1" || '|' || coalesce("addressLine2", '') || '|' || suburb || '|' || state || '|' || postcode || '|' || country || '|' || coalesce("siteContactName", '') || '|' || coalesce("siteContactEmail", '') || '|' || coalesce(phone, '') || '|' || timezone || '|' || coalesce("accessInstructions", '') || '|' || status::text || '|' || coalesce("supervisorId"::text, '') || '|' || "businessId" FROM "Site" WHERE id = '${siteId}'`,
  );
  const [
    siteCode,
    siteName,
    clientName,
    addressLine1,
    addressLine2,
    suburb,
    state,
    postcode,
    country,
    contactName,
    contactEmail,
    phone,
    timezone,
    accessInstructions,
    status,
    supervisorId,
    businessId,
  ] = output.split("|");
  return {
    siteCode,
    siteName,
    clientName,
    addressLine1,
    addressLine2,
    suburb,
    state,
    postcode,
    country,
    contactName,
    contactEmail,
    phone,
    timezone,
    accessInstructions,
    status,
    supervisorId,
    businessId,
  };
}

function auditText(siteId) {
  return adminValue(
    `SELECT action || '|' || coalesce("beforeData"::text, '') || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${siteId}' AND action = 'SITE_UPDATED' ORDER BY "occurredAt" DESC LIMIT 1`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'site003-%@example.test';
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
