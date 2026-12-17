import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
const savedKeys = [
  "DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "APP_ENV", "APP_PUBLIC_ORIGIN",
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
const { listSiteQrLabels, registerSiteQr } = await import("../dist/register-site-qr.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'site010-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("site QR registration", { concurrency: 1, timeout: 120000 }, () => {
  it("registers one active site code and does not reuse a retired token", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const sid = await addStaff(owner.businessId, "SUPERVISOR", "Sid Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const away = await openBusiness("away");
    const north = await addSite(owner.businessId, owner.userId, "ND-1", "North Depot", sam.userId);
    const south = await addSite(owner.businessId, owner.userId, "SD-1", "South Depot", null);

    const registered = await registerSiteQr({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      locationDescription: "Kitchen",
      businessId: away.businessId,
    });
    assert.equal(registered.outcome, "registered");
    assert.equal(registered.labelNumber, 1);
    assert.equal(typeof registered.token, "string");
    assert.equal(registered.token.length > 20, true);
    assert.equal(labelText(north.id), `1|North Depot|ACTIVE|${digest(registered.token)}|`);
    assert.equal(activeCount(north.id), 1);
    assert.equal(auditText(north.id).includes(registered.token), false);
    assert.equal(auditText(north.id).includes("tokenHash"), false);
    assert.deepEqual(
      await registerSiteQr({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: north.id,
      }),
      { error: "active" },
    );
    assert.equal(activeCount(north.id), 1);

    const firstHash = digest(registered.token);
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.qRLabel.updateMany({
        where: { siteId: north.id, labelStatus: "ACTIVE" },
        data: { labelStatus: "RETIRED", retiredAt: new Date("2026-12-13T00:00:00.000Z") },
      }),
    );
    const again = await registerSiteQr({
      sessionId: sam.sessionId,
      membershipId: sam.membershipId,
      siteId: north.id,
    });
    assert.equal(again.outcome, "registered");
    assert.equal(again.labelNumber, 2);
    assert.notEqual(again.token, registered.token);
    assert.equal(activeCount(north.id), 1);
    assert.equal(labelCount(north.id), 2);
    await assert.rejects(() =>
      withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
        tx.qRLabel.create({
          data: {
            siteId: north.id,
            labelNumber: 9,
            locationDescription: "North Depot",
            labelStatus: "RETIRED",
            tokenHash: firstHash,
            keyVersion: 1,
          },
        }),
      ),
    );

    const listed = await listSiteQrLabels({ sessionId: owner.sessionId, membershipId: owner.membershipId });
    assert.equal(listed.outcome, "listed");
    assert.deepEqual(listed.labels, [{ siteId: north.id, labelNumber: 2, token: again.token }]);
    assert.equal(JSON.stringify(listed).includes("tokenHash"), false);
    const supervisorList = await listSiteQrLabels({ sessionId: sam.sessionId, membershipId: sam.membershipId });
    assert.deepEqual(supervisorList.labels, [{ siteId: north.id, labelNumber: 2, token: again.token }]);
    assert.deepEqual(
      await listSiteQrLabels({ sessionId: sid.sessionId, membershipId: sid.membershipId }),
      { outcome: "listed", labels: [] },
    );
    assert.deepEqual(
      await registerSiteQr({
        sessionId: sid.sessionId,
        membershipId: sid.membershipId,
        siteId: north.id,
      }),
      { error: "site" },
    );
    assert.deepEqual(
      await registerSiteQr({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        siteId: north.id,
      }),
      { error: "forbidden" },
    );
    const awaySite = await addSite(away.businessId, away.userId, "AW-1", "Away Depot", null);
    assert.deepEqual(
      await registerSiteQr({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: awaySite.id,
      }),
      { error: "site" },
    );

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await registerSiteQr({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: south.id,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    assert.deepEqual(
      await listSiteQrLabels({ sessionId: owner.sessionId, membershipId: owner.membershipId }),
      { error: "subscription" },
    );
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });
    assert.equal(damagedCount([north.id, south.id]), 0);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/sites/qr",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    const posted = await app.inject({
      method: "POST",
      url: "/sites/qr",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        siteId: south.id,
        locationDescription: "Reception",
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.json().labelNumber, 1);
    assert.equal(typeof posted.json().token, "string");
    assert.equal(posted.body.includes("tokenHash"), false);
    assert.equal(posted.body.includes(away.businessId), false);
    assert.equal(posted.body.includes("Reception"), false);
    assert.equal(labelText(south.id).startsWith("1|South Depot|ACTIVE|"), true);
    await app.close();
  });
});

function digest(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function addSite(businessId, createdByUserId, siteCode, siteName, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.create({
      data: {
        businessId,
        siteCode,
        siteName,
        addressLine1: "10 North Street",
        suburb: "Adelaide",
        state: "SA",
        postcode: "5000",
        country: "Australia",
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
        supervisorId,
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
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const owner = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return {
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
      await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
    }
    if (role === "RECEPTIONIST") {
      await tx.receptionistProfile.create({ data: { businessId, userId: user.id } });
    }
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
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
  return `site010-${label}-${randomUUID()}@example.test`;
}

function labelText(siteId) {
  return adminValue(
    `SELECT "labelNumber"::text || '|' || "locationDescription" || '|' || "labelStatus"::text || '|' || "tokenHash" || '|' || coalesce("installedAt"::text, '') FROM "QRLabel" WHERE "siteId" = '${siteId}' AND "labelStatus" = 'ACTIVE'`,
  );
}

function labelCount(siteId) {
  return Number(adminValue(`SELECT count(*) FROM "QRLabel" WHERE "siteId" = '${siteId}'`));
}

function activeCount(siteId) {
  return Number(adminValue(`SELECT count(*) FROM "QRLabel" WHERE "siteId" = '${siteId}' AND "labelStatus" = 'ACTIVE'`));
}

function damagedCount(siteIds) {
  const list = siteIds.map((siteId) => `'${siteId}'`).join(", ");
  return Number(adminValue(`SELECT count(*) FROM "QRLabel" WHERE "labelStatus" = 'DAMAGED' AND "siteId" IN (${list})`));
}

function auditText(siteId) {
  return adminValue(
    `SELECT coalesce("afterData"::text, '') FROM "AuditEvent" WHERE action = 'QR_LABEL_REGISTERED' AND "entityId" IN (SELECT id FROM "QRLabel" WHERE "siteId" = '${siteId}')`,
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
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1", "-c",
      `DO $$
DECLARE ids uuid[]; businesses uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'site010-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    UPDATE "QRLabel" SET "replacementId" = NULL WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRReplacement" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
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
END $$;`],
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
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
