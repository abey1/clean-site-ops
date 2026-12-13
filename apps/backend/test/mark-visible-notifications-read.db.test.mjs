import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}
process.env.APP_ENV = "development";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { hashPassword } = await import("../dist/password.js");
const { markVisibleNotificationsRead } = await import("../dist/mark-visible-notifications-read.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt152-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("mark visible notifications read", { concurrency: 1, timeout: 120000 }, () => {
  it("sets readAt on the recipient's unread centre notifications", async () => {
    const business = await openBusiness("business", "BUSINESS");
    const basic = await openBusiness("basic", "BASIC");
    const kim = await addStaff(business.businessId, "CLEANER", "Kim Cleaner");
    const first = await notify(business.businessId, business.userId, "A public report was received.");
    const second = await notify(business.businessId, business.userId, "A supply request is waiting for review.");
    const earlier = new Date("2026-12-01T00:00:00.000Z");
    await withBusinessContext(verifiedBusinessId(business.businessId), (tx) =>
      tx.notification.update({ where: { id: first }, data: { readAt: earlier } }),
    );
    const other = await notify(business.businessId, kim.userId, "A public report was received.");
    const basicNote = await notify(basic.businessId, basic.userId, "A public report was received.");
    assert.equal((await markVisibleNotificationsRead({ sessionId: basic.sessionId, membershipId: basic.membershipId })).error, "centre");
    assert.equal(adminValue(`SELECT "readAt" IS NULL FROM "Notification" WHERE id = '${basicNote}'`), "t");
    const read = await markVisibleNotificationsRead({ sessionId: business.sessionId, membershipId: business.membershipId });
    assert.equal(read.outcome, "read");
    assert.equal(read.marked, 1);
    assert.equal(adminValue(`SELECT "readAt" = '${earlier.toISOString()}'::timestamptz FROM "Notification" WHERE id = '${first}'`), "t");
    assert.equal(adminValue(`SELECT "readAt" IS NULL FROM "Notification" WHERE id = '${second}'`), "f");
    assert.equal(adminValue(`SELECT "readAt" IS NULL FROM "Notification" WHERE id = '${other}'`), "t");
    const stamp = adminValue(`SELECT "readAt" FROM "Notification" WHERE id = '${second}'`);
    const again = await markVisibleNotificationsRead({ sessionId: business.sessionId, membershipId: business.membershipId });
    assert.equal(again.outcome, "read");
    assert.equal(again.marked, 0);
    assert.equal(adminValue(`SELECT "readAt" FROM "Notification" WHERE id = '${second}'`), stamp);
    assert.equal(adminValue(`SELECT "readAt" = '${earlier.toISOString()}'::timestamptz FROM "Notification" WHERE id = '${first}'`), "t");
  });
});

async function notify(businessId, userId, message) {
  const type = await getPrismaClient("app_api").notificationType.findUnique({ where: { code: "PUBLIC_REPORT_RECEIVED" }, select: { id: true } });
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.notification.create({
      data: { businessId, notificationTypeId: type.id, recipientUserId: userId, title: "A public report was received", message },
      select: { id: true },
    }),
  ).then((row) => row.id);
}
async function openBusiness(label, plan) {
  const email = `qlt152-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan, name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt152-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}
function subscriptionFor(email) {
  const output = adminValue(`SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`);
  const [id, businessId] = output.split("|");
  return { id, businessId };
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"], {
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt152-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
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
END $$;`, stdio: ["pipe", "pipe", "pipe"] });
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
